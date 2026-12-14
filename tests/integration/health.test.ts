import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

// `connection()` only works inside a Next request; here the handler is called directly.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: () => Promise.resolve(),
}));

/**
 * /api/health and /api/health/ready, called as the Next route handlers, against the real Postgres and Redis
 * containers. The outbox lag is a real row in the real table.
 */

const SECRET = "ci-dummy-cron-secret-00000000000000"; // CRON_SECRET from scripts/dummy-env.mjs
const ready = (headers: Record<string, string> = {}) =>
  new Request("http://localhost:3000/api/health/ready", { headers });

let owner: Client;
let liveness: typeof import("@/app/api/health/route").GET;
let readiness: typeof import("@/app/api/health/ready/route").GET;
let resetReadinessCache: typeof import("@/server/health").resetReadinessCache;

beforeAll(async () => {
  const urls = inject("pgUrls");
  const redis = inject("redisRest");
  /* eslint-disable no-restricted-properties -- test setup points the app at the containers' real endpoints */
  process.env["DATABASE_URL"] = urls.app;
  process.env["DATABASE_URL_AUTH"] = urls.auth;
  process.env["UPSTASH_REDIS_REST_URL"] = redis.url;
  process.env["UPSTASH_REDIS_REST_TOKEN"] = redis.token;
  /* eslint-enable no-restricted-properties */
  ({ GET: liveness } = await import("@/app/api/health/route"));
  ({ GET: readiness } = await import("@/app/api/health/ready/route"));
  ({ resetReadinessCache } = await import("@/server/health"));
  owner = new Client({ connectionString: urls.owner });
  await owner.connect();
});

beforeEach(() => {
  resetReadinessCache();
});

afterAll(async () => {
  await owner.query("delete from outbox_events where event_type = 'health.test'");
  const pools = (globalThis as Record<symbol, { app?: { end(): Promise<void> }; auth?: { end(): Promise<void> } } | undefined>)[
    Symbol.for("savriol.db.pools")
  ];
  await Promise.all([pools?.app?.end(), pools?.auth?.end(), owner.end()]);
});

async function seedEvent(nextAttemptSql: string, status = "pending") {
  await owner.query(
    `insert into outbox_events (event_type, aggregate_id, payload, status, next_attempt_at, created_at)
     values ('health.test', gen_random_uuid(), '{}', $1, ${nextAttemptSql}, now() - interval '3 hours')`,
    [status],
  );
}
const clear = () => owner.query("delete from outbox_events where event_type = 'health.test'");

describe("liveness", () => {
  it("answers 200 {status: ok}, uncached, without touching anything", async () => {
    const response = await liveness();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});

describe("readiness, healthy stack", () => {
  it("without credentials: 200 and only {status}", async () => {
    const response = await readiness(ready());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("with a wrong bearer token: the same minimal body", async () => {
    for (const authorization of ["Bearer wrong", `Basic ${SECRET}`, SECRET, "Bearer "]) {
      resetReadinessCache();
      const response = await readiness(ready({ authorization }));
      expect(await response.json()).toEqual({ status: "ok" });
    }
  });

  it("with the CRON_SECRET bearer: adds db, redis and the outbox lag, and nothing else", async () => {
    const response = await readiness(ready({ authorization: `Bearer ${SECRET}` }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", db: "ok", redis: "ok", outboxLagSeconds: 0 });
  });
});

describe("readiness, outbox lag", () => {
  it("an event overdue by more than 15 minutes makes it 503, and the lag is reported only to the authorized caller", async () => {
    await clear();
    await seedEvent("now() - interval '20 minutes'");
    try {
      const detailed = await readiness(ready({ authorization: `Bearer ${SECRET}` }));
      expect(detailed.status).toBe(503);
      const body = (await detailed.json()) as { status: string; db: string; redis: string; outboxLagSeconds: number };
      expect(body).toMatchObject({ status: "degraded", db: "ok", redis: "ok" });
      expect(body.outboxLagSeconds).toBeGreaterThanOrEqual(1200);
      expect(body.outboxLagSeconds).toBeLessThan(1260);

      resetReadinessCache();
      const anonymous = await readiness(ready());
      expect(anonymous.status).toBe(503);
      expect(await anonymous.json()).toEqual({ status: "degraded" });
    } finally {
      await clear();
    }
  });

  it("an event overdue by a few minutes is reported but still ok", async () => {
    await clear();
    await seedEvent("now() - interval '5 minutes'");
    try {
      const response = await readiness(ready({ authorization: `Bearer ${SECRET}` }));
      expect(response.status).toBe(200);
      const body = (await response.json()) as { outboxLagSeconds: number };
      expect(body.outboxLagSeconds).toBeGreaterThanOrEqual(300);
    } finally {
      await clear();
    }
  });

  it("an event waiting out a retry backoff, or already processing, is not lag, however old it is", async () => {
    await clear();
    await seedEvent("now() + interval '40 minutes'"); // created 3 hours ago, retry due later
    await seedEvent("now() - interval '3 hours'", "processing");
    await seedEvent("now() - interval '3 hours'", "done");
    await seedEvent("now() - interval '3 hours'", "dead");
    try {
      const response = await readiness(ready({ authorization: `Bearer ${SECRET}` }));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ status: "ok", outboxLagSeconds: 0 });
    } finally {
      await clear();
    }
  });
});
