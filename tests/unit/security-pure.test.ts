import { describe, expect, it } from "vitest";
import { AppError } from "@/server/errors";
import { assertAdminOrigin } from "@/server/security/admin-origin";
import { checkAdmin } from "@/server/security/auth-guard-check";
import { clientKey, clientIp } from "@/server/security/client-key";
import { getClientIp, hashIp } from "@/server/security/client-ip";
import { buildCsp } from "@/server/security/csp";
import { securityHeaders } from "@/server/security/headers";
import { assertSameOrigin, HttpError, parseJson } from "@/server/security/request";
import { userAgentFamily } from "@/server/security/user-agent";

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return "PASS";
}

async function statusOf(promise: Promise<unknown>): Promise<number | "OK"> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpError) return error.status;
    throw error;
  }
  return "OK";
}

const post = (headers: Record<string, string>, body?: BodyInit | null) =>
  new Request("http://localhost:3000/api/x", { method: "POST", headers, body: body ?? null });

describe("checkAdmin", () => {
  const admin = { id: "u1", email: "a@example.com", role: "admin", twoFactorEnabled: true };

  it("UNAUTHORIZED without a session", () => {
    expect(codeOf(() => checkAdmin(null, { mfa: true }))).toBe("UNAUTHORIZED");
    expect(codeOf(() => checkAdmin(undefined, { mfa: true }))).toBe("UNAUTHORIZED");
  });
  it("FORBIDDEN for a non-admin, a missing role or a banned admin", () => {
    expect(codeOf(() => checkAdmin({ user: { ...admin, role: "user" } }, { mfa: true }))).toBe("FORBIDDEN");
    expect(codeOf(() => checkAdmin({ user: { ...admin, role: null } }, { mfa: true }))).toBe("FORBIDDEN");
    expect(codeOf(() => checkAdmin({ user: { ...admin, banned: true } }, { mfa: true }))).toBe("FORBIDDEN");
  });
  it("FORBIDDEN without two-factor when mfa is required, allowed when it is not", () => {
    const noMfa = { user: { ...admin, twoFactorEnabled: false } };
    expect(codeOf(() => checkAdmin(noMfa, { mfa: true }))).toBe("FORBIDDEN");
    expect(checkAdmin(noMfa, { mfa: false })).toEqual({ userId: "u1", email: "a@example.com", role: "admin" });
  });
  it("returns the identity for an admin with two-factor", () => {
    expect(checkAdmin({ user: admin }, { mfa: true })).toEqual({ userId: "u1", email: "a@example.com", role: "admin" });
  });
});

describe("assertSameOrigin / assertAdminOrigin", () => {
  const same = { host: "localhost:3000", origin: "http://localhost:3000" };
  it("accepts a matching origin", () => {
    expect(() => {
      assertSameOrigin(post(same));
    }).not.toThrow();
    expect(() => {
      assertAdminOrigin(post(same));
    }).not.toThrow();
  });
  it("rejects a foreign, missing, null or unparsable origin with 403", () => {
    for (const headers of [
      { host: "localhost:3000", origin: "https://evil.example" },
      { host: "localhost:3000", origin: "http://localhost:3001" },
      { host: "localhost:3000" },
      { host: "localhost:3000", origin: "null" },
      { origin: "http://localhost:3000" },
    ]) {
      expect(() => {
        assertSameOrigin(post(headers));
      }).toThrow(HttpError);
      expect(
        codeOf(() => {
          assertAdminOrigin(post(headers));
        }),
      ).toBe("FORBIDDEN");
    }
  });
});

describe("parseJson", () => {
  const schema = { safeParse: (d: unknown) => (typeof d === "object" && d && "ok" in d ? { success: true as const, data: d } : { success: false as const }) };
  const json = { "content-type": "application/json; charset=utf-8" };

  it("parses a valid body", async () => {
    await expect(parseJson(post(json, '{"ok":1}'), schema)).resolves.toEqual({ ok: 1 });
  });
  it("accepts text/plain only when allowed", async () => {
    const req = () => post({ "content-type": "text/plain" }, '{"ok":1}');
    expect(await statusOf(parseJson(req(), schema))).toBe(415);
    expect(await statusOf(parseJson(req(), schema, { contentTypes: ["text/plain"] }))).toBe("OK");
  });
  it("415 without a content type", async () => {
    expect(await statusOf(parseJson(post({}, "{}"), schema))).toBe(415);
  });
  it("413 by Content-Length and by bytes actually read", async () => {
    expect(await statusOf(parseJson(post({ ...json, "content-length": "99999" }, "{}"), schema))).toBe(413);
    expect(await statusOf(parseJson(post(json, JSON.stringify({ ok: "x".repeat(200) })), schema, { maxBytes: 100 }))).toBe(413);
  });
  it("400 for invalid or empty JSON", async () => {
    expect(await statusOf(parseJson(post(json, "{nope"), schema))).toBe(400);
    expect(await statusOf(parseJson(post(json, ""), schema))).toBe(400);
  });
  it("422 when the schema fails, with no details", async () => {
    const error = await parseJson(post(json, '{"x":1}'), schema).catch((e: unknown) => e as HttpError);
    expect(error).toMatchObject({ status: 422, code: "invalid_body", message: "invalid_body" });
  });
  it("treats a request without a body as empty (400)", async () => {
    expect(await statusOf(parseJson(new Request("http://localhost/x", { method: "GET", headers: json }), schema))).toBe(400);
  });
});

describe("client ip and keys", () => {
  it("prefers x-real-ip, then the first x-forwarded-for entry, then 0.0.0.0", () => {
    expect(clientIp(new Headers({ "x-real-ip": " 1.1.1.1 ", "x-forwarded-for": "2.2.2.2" }))).toBe("1.1.1.1");
    expect(clientIp(new Headers({ "x-forwarded-for": "2.2.2.2, 3.3.3.3" }))).toBe("2.2.2.2");
    expect(clientIp(new Headers())).toBe("0.0.0.0");
    expect(getClientIp(new Headers({ "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
  });
  it("clientKey is a stable 22-char base64url HMAC that never contains the IP", async () => {
    const a = await clientKey(new Request("http://x", { headers: { "x-real-ip": "203.0.113.5" } }));
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a).not.toContain("203");
    expect(await clientKey(new Request("http://x", { headers: { "x-real-ip": "203.0.113.5" } }))).toBe(a);
    expect(await clientKey(new Request("http://x", { headers: { "x-real-ip": "203.0.113.6" } }))).not.toBe(a);
  });
  it("hashIp is 64 hex chars, deterministic and per-address", async () => {
    const a = await hashIp("203.0.113.5");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashIp("203.0.113.5")).toBe(a);
    expect(await hashIp("203.0.113.6")).not.toBe(a);
  });
});

describe("buildCsp", () => {
  it("is strict by default", () => {
    const csp = buildCsp({ isDev: false });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("strict-dynamic");
  });
  it("adds nonce and strict-dynamic together, never strict-dynamic alone", () => {
    const csp = buildCsp({ isDev: false, nonce: "abc" });
    expect(csp).toContain("'nonce-abc' 'strict-dynamic'");
  });
  it("adds upgrade-insecure-requests only when enforced", () => {
    expect(buildCsp({ isDev: false, enforce: true })).toMatch(/; upgrade-insecure-requests;/);
  });
  it("allows eval, inline styles and ws only in dev", () => {
    const dev = buildCsp({ isDev: true });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).toContain("ws:");
    expect(dev).toContain("style-src 'self' 'unsafe-inline'");
  });
  it("adds third-party hosts to their own directives", () => {
    const csp = buildCsp({
      isDev: false,
      scriptSrc: ["https://challenges.cloudflare.com"],
      frameSrc: ["https://challenges.cloudflare.com"],
      connectSrc: ["https://api.example"],
      imgSrc: ["https://img.example"],
    });
    expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com");
    expect(csp).toContain("frame-src https://challenges.cloudflare.com");
    expect(csp).toContain("connect-src 'self' https://api.example");
    expect(csp).toContain("img-src 'self' data: blob: https://img.example");
  });
});

describe("securityHeaders", () => {
  const map = Object.fromEntries(securityHeaders.map((h) => [h.key, h.value]));
  it("sets the baseline headers", () => {
    expect(map["X-Content-Type-Options"]).toBe("nosniff");
    expect(map["X-Frame-Options"]).toBe("DENY");
    expect(map["Strict-Transport-Security"]).toBe("max-age=63072000; includeSubDomains");
    expect(map["Strict-Transport-Security"]).not.toContain("preload");
    expect(map["Cross-Origin-Embedder-Policy"]).toBeUndefined();
  });
});

describe("userAgentFamily", () => {
  it.each([
    [null, null],
    ["", null],
    ["curl/8.0", "Bot"],
    ["Googlebot/2.1", "Bot"],
    ["Mozilla/5.0 Chrome/120 Safari/537 Edg/120", "Edge"],
    ["Mozilla/5.0 Chrome/120 Safari/537 OPR/100", "Opera"],
    ["Mozilla/5.0 Gecko/20100101 Firefox/121", "Firefox"],
    ["Mozilla/5.0 Chrome/120 Safari/537", "Chrome"],
    ["Mozilla/5.0 Version/17 Safari/605", "Safari"],
    ["SomethingElse/1.0", "Other"],
  ])("%s → %s", (ua, family) => {
    expect(userAgentFamily(ua)).toBe(family);
  });
});
