import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, beforeEach, describe, it } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { fake, resetFake } from "@/tests/unit/mock-neon";
import type * as OutboxModule from "@/server/jobs/outbox";
import type * as CronRoute from "@/app/api/cron/outbox/route";

/**
 * The worker's pure parts, the claim SQL and the cron endpoint's authorisation. The behaviour with real
 * transactions (retry, dead letter, reclaim, concurrent runs) was verified by hand on a real Postgres 16.
 */
const CRON_SECRET = dummyEnv.CRON_SECRET;
Object.assign(process.env, dummyEnv, {
  DATABASE_URL_MIGRATE: "postgres://savriol_owner:migrate-only@127.0.0.1:5432/savriol",
});

let outbox: typeof OutboxModule;
let cron: typeof CronRoute;
before(async () => {
  outbox = await import("@/server/jobs/outbox");
  cron = await import("@/app/api/cron/outbox/route");
});
beforeEach(() => {
  resetFake();
});

describe("backoff", () => {
  it("is 2^attempts minutes, capped at 60, with +-20% jitter", () => {
    const minutes = (attempts: number, random: number) => outbox.backoffMs(attempts, () => random) / 60_000;
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => minutes(n, 0.5)), [2, 4, 8, 16, 32, 60, 60, 60]);
    assert.equal(minutes(3, 0), 8 * 0.8);
    assert.equal(minutes(3, 1), 8 * 1.2);
  });

  it("gives up after 8 attempts", () => { assert.equal(outbox.MAX_ATTEMPTS, 8); });
});

describe("claimBatch SQL", () => {
  it("also reclaims events stuck in processing for 10 minutes, and counts the attempt", async () => {
    const { withTx } = await import("@/server/db/tx");
    const { claimBatch } = await import("@/server/db/queries/outbox");
    await withTx({ role: "app_worker" }, (tx) => claimBatch(tx, 10));
    const select = fake.queries.map((q) => q.text.replace(/\s+/g, " ")).find((t) => /for update skip locked/.test(t)) ?? "";
    assert.match(select, /"status" = \$1 and "outbox_events"."next_attempt_at" <= now\(\)/);
    assert.match(select, /"status" = \$\d and "outbox_events"."updated_at" < now\(\) - make_interval\(mins => \$\d\)/);
    assert.ok(fake.queries.some((q) => q.values.includes(10)));
  });
});

describe("GET /api/cron/outbox", () => {
  const call = (authorization?: string) =>
    cron.GET(new Request("http://localhost/api/cron/outbox", authorization ? { headers: { authorization } } : {}));

  it("401 without a bearer token, with a wrong one, or with the wrong scheme", async () => {
    for (const header of [undefined, "Bearer wrong", `Basic ${CRON_SECRET}`, CRON_SECRET, "Bearer "]) {
      const response = await call(header);
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
    assert.equal(fake.queries.length, 0);
  });

  it("200 with the secret, returning counts only", async () => {
    const response = await call(`Bearer ${CRON_SECRET}`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { claimed: 0, done: 0, retried: 0, dead: 0 });
  });

  it("compares in constant time, through a digest", () => {
    // The comparison lives in the helper the cron route and the readiness route share.
    const route = readFileSync("app/api/cron/outbox/route.ts", "utf8");
    const helper = readFileSync("server/security/cron-auth.ts", "utf8");
    assert.match(route, /bearerMatches/);
    assert.match(helper, /timingSafeEqual/);
    assert.doesNotMatch(route + helper, /===\s*secret|secret\s*===/);
  });
});
