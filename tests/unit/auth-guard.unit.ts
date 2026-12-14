import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { before, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { AppError } from "@/server/errors";
import { checkAdmin } from "@/server/security/auth-guard-check";
import type * as ProxyModule from "@/proxy";

Object.assign(process.env, dummyEnv, { NODE_ENV: "production" });

let proxy: typeof ProxyModule;
before(async () => {
  proxy = await import("@/proxy");
});

const code = (c: string) => (e: unknown) => e instanceof AppError && e.code === c;
const admin = { user: { id: "u1", email: "a@example.com", role: "admin", banned: false, twoFactorEnabled: true } };

describe("checkAdmin", () => {
  it("accepts an enrolled, unbanned admin", () => {
    assert.deepEqual(checkAdmin(admin, { mfa: true }), { userId: "u1", email: "a@example.com", role: "admin" });
  });

  it("throws UNAUTHORIZED without a session", () => {
    assert.throws(() => checkAdmin(null, { mfa: true }), code("UNAUTHORIZED"));
    assert.throws(() => checkAdmin(undefined, { mfa: false }), code("UNAUTHORIZED"));
  });

  it("throws FORBIDDEN for a non-admin, a banned admin and a missing role", () => {
    for (const user of [
      { ...admin.user, role: "user" },
      { ...admin.user, role: null },
      { ...admin.user, role: "admin,user" },
      { ...admin.user, banned: true },
    ]) {
      assert.throws(() => checkAdmin({ user }, { mfa: true }), code("FORBIDDEN"));
    }
  });

  it("requires two-factor unless mfa is switched off, for the setup page only", () => {
    const noMfa = { user: { ...admin.user, twoFactorEnabled: false } };
    assert.throws(() => checkAdmin(noMfa, { mfa: true }), code("FORBIDDEN"));
    assert.throws(() => checkAdmin({ user: { ...admin.user, twoFactorEnabled: null } }, { mfa: true }), code("FORBIDDEN"));
    assert.equal(checkAdmin(noMfa, { mfa: false }).userId, "u1");
    assert.throws(() => checkAdmin({ user: { ...noMfa.user, role: "user" } }, { mfa: false }), code("FORBIDDEN"));
  });
});

describe("proxy", () => {
  const get = (path: string, headers: Record<string, string> = {}) =>
    proxy.proxy(new NextRequest(`http://localhost:3000${path}`, { headers }));

  it("redirects /admin/** without a session cookie to /admin/login, keeping the path", async () => {
    for (const path of ["/admin", "/admin/leads", "/admin/leads/42?tab=notes"]) {
      const response = await get(path);
      assert.equal(response.status, 307, path);
      const location = new URL(response.headers.get("location") ?? "");
      assert.equal(location.pathname, "/admin/login");
      assert.equal(location.searchParams.get("next"), path);
    }
  });

  it("lets the sign-in and two-factor setup pages through", async () => {
    for (const path of ["/admin/login", "/admin/security/setup"]) assert.equal((await get(path)).status, 200, path);
  });

  it("lets a request with the session cookie through (it checks presence, not validity)", async () => {
    const response = await get("/admin/leads", { cookie: "savriol.session_token=forged.value" });
    assert.equal(response.status, 200);
  });

  it("answers 403 to any request carrying x-middleware-subrequest", async () => {
    for (const path of ["/", "/admin/leads", "/api/contact"]) {
      assert.equal((await get(path, { "x-middleware-subrequest": "middleware" })).status, 403, path);
    }
  });

  it("does not touch ordinary pages, and does not rate limit them", async () => {
    assert.equal((await get("/")).status, 200);
    assert.equal((await get("/work/editorial-storefront")).status, 200);
    const post = await proxy.proxy(new NextRequest("http://localhost:3000/", { method: "POST" }));
    assert.equal(post.headers.get("ratelimit-limit"), null);
  });

  it("matches pages and the API, not static files", () => {
    const [pattern] = proxy.config.matcher;
    const regex = new RegExp(`^${pattern}$`);
    for (const path of ["/", "/admin", "/api/inquiries", "/work/x"]) assert.ok(regex.test(path), path);
    for (const path of ["/_next/static/chunk.js", "/robots.txt", "/_next/image"]) assert.ok(!regex.test(path), path);
  });
});

describe("admin entry points check the session themselves", () => {
  it("every page, route and guarded layout under /admin and /api/admin calls requireAdmin or adminTx", () => {
    const offenders: string[] = [];
    // The sign-in page and the two layouts that only frame pages; every page, route and the guarded layout must check.
    const exempt = ["app/(admin)/admin/(public)/login/", "app/(admin)/admin/layout.tsx", "app/(admin)/admin/(public)/layout.tsx"];
    const walk = (dir: string) => {
      if (!existsSync(dir)) return;
      for (const name of readdirSync(dir)) {
        const path = `${dir}/${name}`;
        if (statSync(path).isDirectory()) walk(path);
        else if (/^(page|layout|route)\.tsx?$/.test(name) && !exempt.some((prefix) => path.startsWith(prefix))) {
          if (!/requireAdmin|adminTx/.test(readFileSync(path, "utf8"))) offenders.push(path);
        }
      }
    };
    walk("app/(admin)/admin");
    walk("app/api/admin");
    assert.deepEqual(offenders, []);
  });
});
