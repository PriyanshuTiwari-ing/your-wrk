import { beforeEach, describe, expect, it, vi } from "vitest";

// The checks are injected, so the decision logic is the real code. The default checks run on stand-in edges
// (database, Redis, the transaction helper); their real behaviour is covered by the integration project.
const edges = vi.hoisted(() => ({
  ping: vi.fn<() => Promise<string>>(),
  redis: true,
  db: vi.fn<() => Promise<void>>(),
  lag: null as string | null,
  warn: vi.fn(),
}));

vi.mock("@/server/db/redis", () => ({ getRedis: () => (edges.redis ? { ping: edges.ping } : null) }));
vi.mock("@/server/db/tx", () => ({
  appDbForHealth: () => edges.db(),
  withTx: (_ctx: unknown, fn: (tx: unknown) => unknown) =>
    Promise.resolve(fn({ select: () => ({ from: () => ({ where: () => Promise.resolve([{ lag: edges.lag }]) }) }) })),
}));
vi.mock("@/server/log/logger", () => ({ logger: { warn: edges.warn } }));

import {
  checkReadiness,
  defaultChecks,
  OUTBOX_MAX_LAG_SECONDS,
  readiness,
  RESULT_TTL_MS,
  resetReadinessCache,
  type ReadinessChecks,
} from "@/server/health";

const healthy: ReadinessChecks = {
  db: () => Promise.resolve(),
  redis: () => Promise.resolve(),
  outboxLagSeconds: () => Promise.resolve(0),
};
const failing = (message: string) => () => Promise.reject(new Error(message));
const never = () => new Promise<never>(() => undefined);

beforeEach(() => {
  edges.ping.mockReset().mockResolvedValue("PONG");
  edges.db.mockReset().mockResolvedValue(undefined);
  edges.redis = true;
  edges.lag = null;
  edges.warn.mockReset();
  resetReadinessCache();
});

describe("checkReadiness", () => {
  it("is ok when everything is healthy", async () => {
    expect(await checkReadiness(healthy)).toEqual({ status: "ok", db: "ok", redis: "ok", outboxLagSeconds: 0 });
  });

  it("is degraded when the database fails, and says only that", async () => {
    const result = await checkReadiness({ ...healthy, db: failing("connect ECONNREFUSED 10.1.2.3:5432 postgres://u:pw@host/db") });
    expect(result).toEqual({ status: "degraded", db: "fail", redis: "ok", outboxLagSeconds: 0 });
    expect(JSON.stringify(result)).not.toMatch(/ECONNREFUSED|10\.1\.2\.3|postgres|pw/);
  });

  it("is degraded when Redis fails", async () => {
    expect(await checkReadiness({ ...healthy, redis: failing("boom") })).toMatchObject({ status: "degraded", redis: "fail", db: "ok" });
  });

  it("is degraded, with a null lag, when the outbox cannot be read", async () => {
    expect(await checkReadiness({ ...healthy, outboxLagSeconds: failing("boom") })).toEqual({
      status: "degraded",
      db: "ok",
      redis: "ok",
      outboxLagSeconds: null,
    });
  });

  it("treats the lag limit as inclusive: at the limit is ok, one second over is degraded", async () => {
    const at = await checkReadiness({ ...healthy, outboxLagSeconds: () => Promise.resolve(OUTBOX_MAX_LAG_SECONDS) });
    const over = await checkReadiness({ ...healthy, outboxLagSeconds: () => Promise.resolve(OUTBOX_MAX_LAG_SECONDS + 1) });
    expect(at.status).toBe("ok");
    expect(over).toMatchObject({ status: "degraded", db: "ok", redis: "ok", outboxLagSeconds: OUTBOX_MAX_LAG_SECONDS + 1 });
  });

  it("gives each check its own deadline, and runs them in parallel", async () => {
    const started = Date.now();
    const result = await checkReadiness({ db: never, redis: never, outboxLagSeconds: never }, 60);
    const elapsed = Date.now() - started;
    expect(result).toEqual({ status: "degraded", db: "fail", redis: "fail", outboxLagSeconds: null });
    expect(elapsed).toBeGreaterThanOrEqual(55);
    expect(elapsed).toBeLessThan(180); // three sequential 60 ms waits would take 180 ms or more
  });

  it("one hung check does not delay or fail the others", async () => {
    const result = await checkReadiness({ ...healthy, redis: never }, 60);
    expect(result).toMatchObject({ status: "degraded", db: "ok", redis: "fail", outboxLagSeconds: 0 });
  });

  it("logs the check and the error class only, never the message", async () => {
    await checkReadiness({ ...healthy, db: failing("password authentication failed for user savriol_app at db.internal") });
    expect(edges.warn).toHaveBeenCalledTimes(1);
    const [fields, message] = edges.warn.mock.calls[0] as [Record<string, unknown>, string];
    expect(fields).toEqual({ check: "db", errorName: "Error" });
    expect(JSON.stringify([fields, message])).not.toMatch(/password|savriol_app|internal/);
  });
});

describe("default checks", () => {
  it("db: delegates to appDbForHealth", async () => {
    await defaultChecks.db();
    expect(edges.db).toHaveBeenCalledOnce();
    edges.db.mockRejectedValue(new Error("down"));
    await expect(defaultChecks.db()).rejects.toThrow();
  });

  it("redis: PING must answer PONG; missing configuration and other replies fail", async () => {
    await expect(defaultChecks.redis()).resolves.toBeUndefined();
    edges.ping.mockResolvedValue("nope");
    await expect(defaultChecks.redis()).rejects.toThrow();
    edges.redis = false;
    await expect(defaultChecks.redis()).rejects.toThrow();
  });

  it("outbox: no due event is 0 seconds; a lag is rounded down to whole seconds and never negative", async () => {
    edges.lag = null;
    expect(await defaultChecks.outboxLagSeconds()).toBe(0);
    edges.lag = "1234.987";
    expect(await defaultChecks.outboxLagSeconds()).toBe(1234);
    edges.lag = "-3.2";
    expect(await defaultChecks.outboxLagSeconds()).toBe(0);
  });
});

describe("readiness (shared result)", () => {
  it("runs the checks once for callers within the TTL, and again after it", async () => {
    const t0 = 1_000_000;
    await Promise.all([readiness(t0), readiness(t0 + 10), readiness(t0 + RESULT_TTL_MS - 1)]);
    expect(edges.db).toHaveBeenCalledTimes(1);
    await readiness(t0 + RESULT_TTL_MS);
    expect(edges.db).toHaveBeenCalledTimes(2);
  });
});
