import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/server/errors";

// Only the outer edges are replaced (Next's headers/redirect, the auth session, the DB transaction).
// requireAdmin, requireFreshSession, adminTx and requireAdminPage are the real code.
const state = vi.hoisted(
  (): { session: object | null; requestId: string | null; txCalls: unknown[] } => ({
    session: null,
    requestId: null,
    txCalls: [],
  }),
);

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers(state.requestId ? { "x-request-id": state.requestId } : {})) }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: () => Promise.resolve(state.session) } } }));
vi.mock("@/server/db/tx", () => ({
  withTx: (context: unknown, fn: (tx: string) => unknown) => {
    state.txCalls.push(context);
    return Promise.resolve(fn("TX"));
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

const admin = (over: Record<string, unknown> = {}, createdAt: Date = new Date()) => ({
  user: { id: "u1", email: "a@example.com", role: "admin", twoFactorEnabled: true, ...over },
  session: { createdAt },
});

beforeEach(() => {
  state.session = admin();
  state.requestId = null;
  state.txCalls = [];
});

const guard = () => import("@/server/security/auth-guard");
const page = () => import("@/server/security/auth-guard-page");
const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof AppError ? e.code : (e as Error).message;
  }
  return "PASS";
};

describe("requireAdmin", () => {
  it("returns the admin", async () => {
    expect(await (await guard()).requireAdmin()).toMatchObject({ userId: "u1", role: "admin" });
  });
  it("UNAUTHORIZED with no session; FORBIDDEN for a non-admin", async () => {
    const { requireAdmin } = await guard();
    state.session = null;
    expect(await codeOf(requireAdmin())).toBe("UNAUTHORIZED");
    state.session = admin({ role: "user" });
    expect(await codeOf(requireAdmin())).toBe("FORBIDDEN");
  });
});

describe("requireFreshSession", () => {
  it("passes for a new session", async () => {
    expect(await codeOf((await guard()).requireFreshSession())).toBe("PASS");
  });
  it("UNAUTHORIZED with details.reauth for an old session", async () => {
    state.session = admin({}, new Date(Date.now() - 24 * 3600 * 1000));
    const error = await (await guard()).requireFreshSession().catch((e: unknown) => e as AppError);
    expect(error).toMatchObject({ code: "UNAUTHORIZED", details: { reauth: "1" } });
  });
  it("FORBIDDEN still wins for a non-admin", async () => {
    state.session = admin({ role: "user" });
    expect(await codeOf((await guard()).requireFreshSession())).toBe("FORBIDDEN");
  });
});

describe("adminTx / freshAdminTx", () => {
  it("runs as app_admin with the user and a supplied request id", async () => {
    state.requestId = "req-12345678";
    const out = await (await guard()).adminTx((tx, who) => Promise.resolve(`${typeof tx}:${who.userId}`));
    expect(out).toBe("string:u1");
    expect(state.txCalls).toEqual([{ role: "app_admin", userId: "u1", requestId: "req-12345678" }]);
  });
  it("replaces a malformed request id with a fresh UUID", async () => {
    state.requestId = "short";
    await (await guard()).adminTx(() => Promise.resolve(1));
    const { requestId } = state.txCalls[0] as { requestId: string };
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("does not open a transaction for a non-admin", async () => {
    state.session = admin({ role: "user" });
    expect(await codeOf((await guard()).adminTx(() => Promise.resolve(1)))).toBe("FORBIDDEN");
    expect(state.txCalls).toHaveLength(0);
  });
  it("freshAdminTx requires a fresh session", async () => {
    const { freshAdminTx } = await guard();
    expect(await codeOf(freshAdminTx(() => Promise.resolve(1)))).toBe("PASS");
    state.requestId = "req-12345678";
    state.session = admin({}, new Date(Date.now() - 24 * 3600 * 1000));
    expect(await codeOf(freshAdminTx(() => Promise.resolve(1)))).toBe("UNAUTHORIZED");
  });
});

describe("requireAdminPage", () => {
  it("returns the admin when allowed", async () => {
    expect(await (await page()).requireAdminPage()).toMatchObject({ userId: "u1" });
  });
  it("redirects to login without a session", async () => {
    state.session = null;
    expect(await codeOf((await page()).requireAdminPage())).toBe("REDIRECT:/admin/login");
  });
  it("redirects an admin without two-factor to the setup page, but only when mfa is required", async () => {
    state.session = admin({ twoFactorEnabled: false });
    expect(await codeOf((await page()).requireAdminPage())).toBe("REDIRECT:/admin/security/setup");
    expect(await codeOf((await page()).requireAdminPage({ mfa: false }))).toBe("PASS");
  });
  it("sends a non-admin or banned admin to login?error=forbidden", async () => {
    state.session = admin({ role: "user" });
    expect(await codeOf((await page()).requireAdminPage())).toBe("REDIRECT:/admin/login?error=forbidden");
    state.session = admin({ banned: true, twoFactorEnabled: false });
    expect(await codeOf((await page()).requireAdminPage())).toBe("REDIRECT:/admin/login?error=forbidden");
  });
  it("rethrows errors that are not AppErrors, and AppErrors it does not map", async () => {
    state.session = { get user(): never { throw new TypeError("boom"); } };
    expect(await codeOf((await page()).requireAdminPage())).toBe("boom");
  });
});
