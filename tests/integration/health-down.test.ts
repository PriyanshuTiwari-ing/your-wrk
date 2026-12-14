import { afterAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

/**
 * Readiness while a dependency is unreachable. Each scenario points one dependency at a closed port, with fresh
 * module state (the app's pools and clients are created once per module graph), and checks the answer arrives
 * within the 2 s check deadline as a 503 that names no host, port or error.
 */

const SECRET = "ci-dummy-cron-secret-00000000000000";
const CLOSED = "http://127.0.0.1:9";
const POOLS = Symbol.for("savriol.db.pools");

type Pools = { app?: { end(): Promise<void> }; auth?: { end(): Promise<void> } };
const poolStore = () => (globalThis as Record<symbol, Pools | undefined>)[POOLS];

async function endPools() {
  const pools = poolStore();
  await Promise.allSettled([pools?.app?.end(), pools?.auth?.end()]);
  Reflect.deleteProperty(globalThis, POOLS);
}

async function readyWith(env: { db: string; redis: { url: string; token: string } }, authorized: boolean) {
  await endPools();
  vi.resetModules();
  /* eslint-disable no-restricted-properties -- each scenario points the app at a different endpoint */
  process.env["DATABASE_URL"] = env.db;
  process.env["DATABASE_URL_AUTH"] = env.db;
  process.env["UPSTASH_REDIS_REST_URL"] = env.redis.url;
  process.env["UPSTASH_REDIS_REST_TOKEN"] = env.redis.token;
  /* eslint-enable no-restricted-properties */
  const { GET } = await import("@/app/api/health/ready/route");
  const started = Date.now();
  const response = await GET(
    new Request("http://localhost:3000/api/health/ready", authorized ? { headers: { authorization: `Bearer ${SECRET}` } } : {}),
  );
  return { response, elapsed: Date.now() - started, text: await response.text() };
}

const closedDb = () => {
  const url = new URL(inject("pgUrls").app);
  url.host = "127.0.0.1:9";
  return url.toString();
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterAll(endPools);

describe("readiness with a dependency down", () => {
  it("Redis unreachable: 503, redis fail, db ok, within the deadline", async () => {
    const { response, elapsed, text } = await readyWith(
      { db: inject("pgUrls").app, redis: { url: CLOSED, token: inject("redisRest").token } },
      true,
    );
    expect(response.status).toBe(503);
    expect(JSON.parse(text)).toMatchObject({ status: "degraded", db: "ok", redis: "fail", outboxLagSeconds: 0 });
    expect(elapsed).toBeLessThan(2500);
  });

  it("Redis unreachable, no credentials: 503 and only {status}", async () => {
    const { response, text } = await readyWith(
      { db: inject("pgUrls").app, redis: { url: CLOSED, token: inject("redisRest").token } },
      false,
    );
    expect(response.status).toBe(503);
    expect(JSON.parse(text)).toEqual({ status: "degraded" });
    expect(text).not.toMatch(/127\.0\.0\.1|ECONN|fetch|redis/i);
  });

  it("database unreachable: 503, db fail, outbox unreadable, within the deadline, redis still ok", async () => {
    const { response, elapsed, text } = await readyWith({ db: closedDb(), redis: inject("redisRest") }, true);
    expect(response.status).toBe(503);
    expect(JSON.parse(text)).toEqual({ status: "degraded", db: "fail", redis: "ok", outboxLagSeconds: null });
    expect(elapsed).toBeLessThan(2500);
  });

  it("never leaks a host, port, driver message or connection string, authorized or not", async () => {
    for (const authorized of [true, false]) {
      const { text } = await readyWith({ db: closedDb(), redis: { url: CLOSED, token: inject("redisRest").token } }, authorized);
      expect(text).not.toMatch(/127\.0\.0\.1|:9\b|ECONN|connect|postgres|savriol|password|refused|timeout|Error/i);
    }
  });

  it("everything down: 503, still within one deadline (the checks run in parallel)", async () => {
    const { response, elapsed, text } = await readyWith({ db: closedDb(), redis: { url: CLOSED, token: "x".repeat(32) } }, true);
    expect(response.status).toBe(503);
    expect(JSON.parse(text)).toEqual({ status: "degraded", db: "fail", redis: "fail", outboxLagSeconds: null });
    expect(elapsed).toBeLessThan(2500);
  });
});
