import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { Redis } from "@upstash/redis";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { AppError } from "@/server/errors";

/**
 * requireAdmin against a real Better Auth instance: the container database as savriol_auth, the SRH Redis
 * (rate limits and the session cache), real users created through the server API, real session cookies from
 * signInEmail, and real two-factor enrolment with a TOTP code. Only Next's request-scoped `headers()` and
 * `cookies()` are stood in for, because there is no Next request here: `headers()` returns the headers of the
 * "request" a test is making.
 */

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(request.headers),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined, delete: () => undefined, getAll: () => [] }),
}));
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

const RUN = Date.now().toString(36);
const PASSWORD = "correct-horse-battery-staple";
const ORIGIN = "http://localhost:3000";
const email = (name: string) => `ag-${name}-${RUN}@example.com`;

type Auth = typeof import("@/server/auth/auth").auth;
let auth: Auth;
let requireAdmin: typeof import("@/server/security/auth-guard").requireAdmin;
let owner: Client;

/** The Cookie header for a response's Set-Cookie headers. */
function cookieHeader(headers: Headers): string {
  return headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .filter((c): c is string => Boolean(c) && !c?.endsWith("="))
    .join("; ");
}

async function signIn(name: string): Promise<Headers> {
  const { headers } = await auth.api.signInEmail({ body: { email: email(name), password: PASSWORD }, returnHeaders: true });
  const cookie = cookieHeader(headers);
  expect(cookie).toContain("savriol.session_token=");
  return new Headers({ cookie });
}

/**
 * Enrols two-factor for the signed-in user with a real TOTP code. Confirming enrolment makes Better Auth revoke the
 * session it was done with and issue a new one, so this returns the headers of that new session.
 */
async function enableTwoFactor(session: Headers): Promise<Headers> {
  const enabled = await auth.api.enableTwoFactor({ body: { password: PASSWORD }, headers: session });
  if (!("totpURI" in enabled)) throw new Error("expected a TOTP enrolment");
  const secret = new URL(enabled.totpURI).searchParams.get("secret");
  expect(secret).toBeTruthy();
  const code = await createOTP(base32.decode(secret ?? "")).totp();
  const { headers } = await auth.api.verifyTOTP({ body: { code }, headers: session, returnHeaders: true });
  const cookie = cookieHeader(headers);
  expect(cookie).toContain("savriol.session_token=");
  return new Headers({ cookie });
}

async function createUser(name: string, role: "admin" | "user") {
  await auth.api.createUser({ body: { email: email(name), password: PASSWORD, name, role } });
}

/** Runs requireAdmin as the "request" carrying these headers. */
function guard(headers: Headers, options?: { mfa?: boolean }) {
  request.headers = headers;
  return requireAdmin(options);
}

async function errorOf(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("expected requireAdmin to throw");
}

const sessions: Record<string, Headers> = {};

beforeAll(async () => {
  const urls = inject("pgUrls");
  const redis = inject("redisRest");
  /* eslint-disable no-restricted-properties -- test setup points the app at the containers' real endpoints */
  process.env["DATABASE_URL"] = urls.app;
  process.env["DATABASE_URL_AUTH"] = urls.auth;
  process.env["UPSTASH_REDIS_REST_URL"] = redis.url;
  process.env["UPSTASH_REDIS_REST_TOKEN"] = redis.token;
  /* eslint-enable no-restricted-properties */

  ({ auth } = await import("@/server/auth/auth"));
  ({ requireAdmin } = await import("@/server/security/auth-guard"));
  owner = new Client({ connectionString: urls.owner });
  await owner.connect();

  // Users, through the server API (no public sign-up exists, so this is how accounts come to be).
  await createUser("admin2fa", "admin");
  await createUser("adminno2fa", "admin");
  await createUser("plain", "user");
  await createUser("banned", "admin");

  sessions["admin2fa"] = await enableTwoFactor(await signIn("admin2fa"));
  sessions["adminno2fa"] = await signIn("adminno2fa");
  sessions["plain"] = await signIn("plain");
  sessions["banned"] = await enableTwoFactor(await signIn("banned"));
});

afterAll(async () => {
  await owner.query(`delete from "user" where email like $1`, [`ag-%-${RUN}@example.com`]);
  const pools = (globalThis as Record<symbol, { app?: { end(): Promise<void> }; auth?: { end(): Promise<void> } } | undefined>)[
    Symbol.for("savriol.db.pools")
  ];
  await Promise.all([pools?.app?.end(), pools?.auth?.end(), owner.end()]);
});

describe("requireAdmin with real sessions", () => {
  it("UNAUTHORIZED without a cookie", async () => {
    const error = await errorOf(guard(new Headers()));
    expect(error).toMatchObject({ code: "UNAUTHORIZED", status: 401 });
  });

  it("UNAUTHORIZED with a forged or garbage session cookie", async () => {
    const error = await errorOf(guard(new Headers({ cookie: "savriol.session_token=not-a-real-token.abc123" })));
    expect(error.code).toBe("UNAUTHORIZED");
  });

  it("FORBIDDEN for a plain user, with or without mfa", async () => {
    expect((await errorOf(guard(sessions["plain"] as Headers))).code).toBe("FORBIDDEN");
    expect((await errorOf(guard(sessions["plain"] as Headers, { mfa: false }))).code).toBe("FORBIDDEN");
  });

  it("FORBIDDEN for an admin without two-factor (mfa is the default)", async () => {
    const error = await errorOf(guard(sessions["adminno2fa"] as Headers));
    expect(error).toMatchObject({ code: "FORBIDDEN", status: 403 });
    expect(error.publicMessage).toMatch(/two-factor/i);
  });

  it("allows an admin without two-factor when mfa is explicitly false", async () => {
    const admin = await guard(sessions["adminno2fa"] as Headers, { mfa: false });
    expect(admin).toMatchObject({ email: email("adminno2fa"), role: "admin" });
  });

  it("allows an admin with two-factor", async () => {
    const admin = await guard(sessions["admin2fa"] as Headers);
    expect(admin).toMatchObject({ email: email("admin2fa"), role: "admin" });
    expect(admin.userId).toBeTruthy();
  });

  it("FORBIDDEN for a banned admin whose session still exists", async () => {
    expect((await guard(sessions["banned"] as Headers)).email).toBe(email("banned"));

    // A ban made in the database leaves the session row in place. Better Auth keeps a snapshot of the user in the
    // Redis session entry, so drop that entry (as its expiry would) and the guard sees the banned user.
    await owner.query(`update "user" set banned = true where email = $1`, [email("banned")]);
    const cookie = sessions["banned"]?.get("cookie") ?? "";
    const signed = decodeURIComponent(cookie.split("savriol.session_token=")[1]?.split(";")[0] ?? "");
    const token = signed.split(".")[0] ?? "";
    expect(token).not.toBe("");
    await new Redis(inject("redisRest")).del(`ba:${token}`);

    expect((await errorOf(guard(sessions["banned"] as Headers))).code).toBe("FORBIDDEN");
    expect((await errorOf(guard(sessions["banned"] as Headers, { mfa: false }))).code).toBe("FORBIDDEN");
  });

  it("a ban made through the API revokes the session (UNAUTHORIZED) and blocks sign-in", async () => {
    await createUser("banapi", "admin");
    const session = await enableTwoFactor(await signIn("banapi"));
    const target = await guard(session);

    await auth.api.banUser({ body: { userId: target.userId, banReason: "test" }, headers: sessions["admin2fa"] as Headers });

    expect((await errorOf(guard(session))).code).toBe("UNAUTHORIZED");
    const refused = await auth.api
      .signInEmail({ body: { email: email("banapi"), password: PASSWORD } })
      .catch((e: unknown) => e as { body?: { code?: string } });
    expect(refused).toMatchObject({ body: { code: "BANNED_USER" } });
  });

  it("UNAUTHORIZED once the session is revoked, even though the cookie is still presented", async () => {
    await createUser("revoked", "admin");
    const session = await enableTwoFactor(await signIn("revoked"));
    expect((await guard(session)).email).toBe(email("revoked"));

    await auth.api.signOut({ headers: session });
    expect((await errorOf(guard(session))).code).toBe("UNAUTHORIZED");
  });
});

describe("sign-up is closed", () => {
  const body = { email: email("newcomer"), password: PASSWORD, name: "Newcomer" };

  it("auth.api.signUpEmail is rejected and creates no user", async () => {
    const error = await auth.api.signUpEmail({ body }).catch((e: unknown) => e as { statusCode?: number; body?: { code?: string } });
    expect(error).toMatchObject({ statusCode: 400, body: { code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" } });
    const { rowCount } = await owner.query(`select 1 from "user" where email = $1`, [body.email]);
    expect(rowCount).toBe(0);
  });

  it("POST /api/auth/sign-up/email over HTTP is rejected and creates no user", async () => {
    const response = await auth.handler(
      new Request(`${ORIGIN}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, "x-real-ip": "203.0.113.50" },
        body: JSON.stringify(body),
      }),
    );
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code?: string }).code).toBe("EMAIL_PASSWORD_SIGN_UP_DISABLED");
    const { rowCount } = await owner.query(`select 1 from "user" where email = $1`, [body.email]);
    expect(rowCount).toBe(0);
  });

  it("an anonymous caller cannot create a user through the admin endpoint over HTTP", async () => {
    const response = await auth.handler(
      new Request(`${ORIGIN}/api/auth/admin/create-user`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, "x-real-ip": "203.0.113.51" },
        body: JSON.stringify({ ...body, role: "admin" }),
      }),
    );
    expect(response.status).toBe(401);
    const { rowCount } = await owner.query(`select 1 from "user" where email = $1`, [body.email]);
    expect(rowCount).toBe(0);
  });
});
