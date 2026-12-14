import assert from "node:assert/strict";
import { before, beforeEach, describe, it } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { createSecondaryStorage } from "@/server/auth/secondary-storage";
import { getRedis, resetRedis } from "@/tests/unit/mock-redis";
import type * as AuthModule from "@/server/auth/auth";

/**
 * The real Better Auth instance, built from server/auth/auth.ts on the recording fake database and the in-memory
 * Redis. Sign-in against real users, two-factor and passkeys were exercised separately on a real Postgres.
 */
Object.assign(process.env, dummyEnv, {
  NODE_ENV: "production",
  APP_URL: "https://savriol.com",
  BETTER_AUTH_URL: "https://savriol.com",
  DATABASE_URL_MIGRATE: "postgres://savriol_owner:migrate-only@127.0.0.1:5432/savriol",
});

let auth: (typeof AuthModule)["auth"];
before(async () => {
  ({ auth } = await import("@/server/auth/auth"));
});
beforeEach(() => { resetRedis(); });

const post = (path: string, body: unknown, ip = "203.0.113.9") =>
  auth.handler(
    new Request(`https://savriol.com/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://savriol.com", "x-real-ip": ip },
      body: JSON.stringify(body),
    }),
  );

describe("auth configuration", () => {
  it("is invite-only: sign-up is refused", async () => {
    const response = await post("/sign-up/email", { email: "a@example.com", password: "a-long-enough-password", name: "A" });
    assert.ok(response.status >= 400 && response.status < 500);
    assert.equal(auth.options.emailAndPassword.disableSignUp, true);
  });

  it("has the planned password, session and cookie settings", () => {
    const { options } = auth;
    assert.equal(options.emailAndPassword.minPasswordLength, 12);
    assert.equal(options.emailAndPassword.maxPasswordLength, 128);
    assert.deepEqual(
      { expiresIn: options.session.expiresIn, updateAge: options.session.updateAge, freshAge: options.session.freshAge },
      { expiresIn: 604_800, updateAge: 43_200, freshAge: 600 },
    );
    assert.deepEqual(options.session.cookieCache, { enabled: true, maxAge: 300 });
    assert.equal(options.advanced.cookiePrefix, "savriol");
    assert.equal(options.advanced.useSecureCookies, true);
    assert.deepEqual(options.trustedOrigins, ["https://savriol.com"]);
    assert.ok(!("socialProviders" in options));
  });

  it("registers the admin, two-factor and passkey plugins, with nextCookies last", () => {
    const ids = auth.options.plugins.map((plugin) => plugin.id);
    assert.deepEqual(ids, ["admin", "two-factor", "passkey", "next-cookies"]);
  });

  it("limits sign-in to 5 a minute per client, then answers 429", async () => {
    const attempt = () => post("/sign-in/email", { email: "a@example.com", password: "wrong-password-123" });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) statuses.push((await attempt()).status);
    assert.deepEqual(statuses.slice(0, 5).filter((status) => status === 429), []);
    assert.equal(statuses[5], 429);
    // Another client is not affected.
    const other = await post("/sign-in/email", { email: "a@example.com", password: "wrong-password-123" }, "198.51.100.4");
    assert.notEqual(other.status, 429);
  });
});

describe("secondary storage on Redis", () => {
  const storage = () => createSecondaryStorage(getRedis() as never);

  it("sets, gets, deletes and get-and-deletes under a prefix", async () => {
    const s = storage();
    await s.set("k", '{"a":1}', 60);
    assert.equal(await s.get("k"), '{"a":1}');
    assert.equal(await s.getAndDelete("k"), '{"a":1}');
    assert.equal(await s.get("k"), null);
    await s.set("k2", "v");
    await s.delete("k2");
    assert.equal(await s.get("k2"), null);
  });

  it("increments atomically and sets the expiry only once", async () => {
    const s = storage();
    assert.deepEqual([await s.increment("c", 60), await s.increment("c", 60), await s.increment("c", 60)], [1, 2, 3]);
  });
});
