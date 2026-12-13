import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { describe, it } from "node:test";
import { FRESH_AGE_SECONDS, FRESH_SESSION_PATHS, SECURITY_EVENTS, isFresh } from "@/server/auth/policy";

/**
 * The session policy as data, and source guards that every sensitive path uses it. The behaviour inside Better Auth
 * (stale session refused with SESSION_NOT_FRESH, revoked session signed out on its next request, one audit row per
 * security event) was verified by hand against a real Postgres 16 with the real library.
 */
const read = (path: string) => readFileSync(path, "utf8");
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const NOW = 1_800_000_000_000;

describe("isFresh", () => {
  it("is true for a session younger than the fresh window and false from the window on", () => {
    assert.equal(FRESH_AGE_SECONDS, 600);
    assert.equal(isFresh(NOW - 1000, NOW), true);
    assert.equal(isFresh(NOW - 599_999, NOW), true);
    assert.equal(isFresh(NOW - 600_000, NOW), false);
    assert.equal(isFresh(new Date(NOW - 3_600_000), NOW), false);
    assert.equal(isFresh(new Date(NOW - 10_000).toISOString(), NOW), true);
    assert.equal(isFresh(NOW - 90_000, NOW, 60), false);
  });
});

describe("policy tables", () => {
  it("every path that needs a fresh session is also a recorded security event", () => {
    for (const path of FRESH_SESSION_PATHS) assert.ok(path in SECURITY_EVENTS, path);
  });

  it("covers password change, two-factor off, and creating or empowering an admin", () => {
    for (const path of ["/change-password", "/two-factor/disable", "/admin/create-user", "/admin/set-role"]) {
      assert.ok(FRESH_SESSION_PATHS.includes(path), path);
    }
  });

  it("records the session, password, backup-code and passkey events", () => {
    for (const path of ["/revoke-session", "/revoke-sessions", "/revoke-other-sessions", "/change-password", "/two-factor/generate-backup-codes", "/passkey/verify-registration"]) {
      assert.match(SECURITY_EVENTS[path] ?? "", /^security\./, path);
    }
  });
});

describe("source guards", () => {
  it("the auth configuration uses the policy: freshAge, both hooks, and the two-factor database hook", () => {
    const auth = code(read("server/auth/auth.ts"));
    assert.match(auth, /freshAge: FRESH_AGE_SECONDS/);
    assert.match(auth, /hooks: \{ before: requireFreshForSensitivePaths, after: auditSecurityEvents \}/);
    assert.match(auth, /auditTwoFactorEnabled/);
  });

  it("mfa: false is used on the two-factor setup page and nowhere else", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (["node_modules", ".next", ".git", "tests", "docs"].includes(name)) continue;
        const path = `${dir}/${name}`;
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name) && /mfa:\s*false/.test(code(read(path)))) hits.push(path);
      }
    };
    walk(".");
    assert.deepEqual(hits.sort(), ["./app/(admin)/admin/(public)/security/setup/page.tsx"]);
  });

  it("deleting a case study or media, changing a password and adding an admin need a fresh session", () => {
    assert.match(code(read("server/services/admin-case-studies.ts")), /softDeleteCaseStudy = [^\n]*freshAdminTx/);
    assert.match(code(read("server/services/media.ts")), /deleteMedia[\s\S]*freshAdminTx/);
    const actions = code(read("app/(admin)/admin/(protected)/security/actions.ts"));
    for (const name of ["changePasswordAction", "addAdminAction"]) {
      const body = actions.slice(actions.indexOf(`function ${name}`));
      assert.match(body.slice(0, 200), /requireFreshSession\(\)/, name);
    }
  });

  it("a stale session is answered with details.reauth, which the browser turns into the sign-in redirect", () => {
    assert.match(code(read("server/security/auth-guard.ts")), /details: \{ reauth: "1" \}/);
    assert.match(code(read("app/(admin)/_components/reauth.ts")), /\/admin\/login\?reauth=1&next=/);
  });

  it("session tokens never reach the browser: the security page passes ids only", () => {
    const page = code(read("app/(admin)/admin/(protected)/security/page.tsx"));
    assert.doesNotMatch(page, /token/);
  });
});
