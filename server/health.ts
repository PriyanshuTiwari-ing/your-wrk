import "server-only";
import { and, eq, lte, sql } from "drizzle-orm";
import { getRedis } from "@/server/db/redis";
import { outboxEvents } from "@/server/db/schema";
import { appDbForHealth, withTx } from "@/server/db/tx";
import { logger } from "@/server/log/logger";

/**
 * Readiness checks for /api/health/ready. Three things must work for the site to take a lead:
 *  - the database answers `select 1` (as the login role, no role switch);
 *  - Redis answers PING (rate limits and the auth session cache);
 *  - the outbox is draining: no due pending event is more than OUTBOX_MAX_LAG_SECONDS overdue.
 *
 * Each check has its own deadline and they run in parallel. Nothing here returns or logs a hostname, a version, an
 * error message or a connection string: a failed check is only "fail" in the result and its name and error class in the log.
 */

export const CHECK_TIMEOUT_MS = 2000;
/**
 * Emails go out at request time (`after()`); the daily cron is only a safety net. A due event still pending after
 * this long means the request-time run failed or never happened. Lag counts from `next_attempt_at`, not
 * `created_at`, so an event waiting out a retry backoff is not lag.
 */
export const OUTBOX_MAX_LAG_SECONDS = 15 * 60;
/** Probes are exempt from rate limiting, so repeat callers share one result for this long. */
export const RESULT_TTL_MS = 5000;

export type Readiness = {
  status: "ok" | "degraded";
  db: "ok" | "fail";
  redis: "ok" | "fail";
  /** Seconds the oldest due pending event is overdue (0 when none). null when the outbox could not be read. */
  outboxLagSeconds: number | null;
};

export type ReadinessChecks = {
  db: () => Promise<void>;
  redis: () => Promise<void>;
  outboxLagSeconds: () => Promise<number>;
};

/** Rejects after `ms`. The underlying work is not cancelled, but its result no longer matters. */
function within<T>(work: () => Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("timeout"));
    }, ms);
    work().then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error("failed"));
      },
    );
  });
}

export const defaultChecks: ReadinessChecks = {
  db: () => appDbForHealth(),
  redis: async () => {
    const redis = getRedis();
    if (!redis) throw new Error("not configured");
    const reply = await redis.ping();
    if (reply !== "PONG") throw new Error("unexpected reply");
  },
  outboxLagSeconds: () =>
    withTx({ role: "app_worker" }, async (tx) => {
      const rows = await tx
        .select({
          lag: sql<string | null>`extract(epoch from (now() - min(${outboxEvents.nextAttemptAt})))`,
        })
        .from(outboxEvents)
        .where(and(eq(outboxEvents.status, "pending"), lte(outboxEvents.nextAttemptAt, sql`now()`)));
      const lag = rows[0]?.lag;
      return lag === null || lag === undefined ? 0 : Math.max(0, Math.floor(Number(lag)));
    }),
};

async function settle<T>(check: string, work: () => Promise<T>, timeoutMs: number): Promise<T | null> {
  try {
    return await within(work, timeoutMs);
  } catch (error) {
    logger.warn({ check, errorName: error instanceof Error ? error.name : "Error" }, "readiness check failed");
    return null;
  }
}

/** Runs the three checks in parallel, each with its own deadline. */
export async function checkReadiness(
  checks: ReadinessChecks = defaultChecks,
  timeoutMs: number = CHECK_TIMEOUT_MS,
): Promise<Readiness> {
  const [db, redis, lag] = await Promise.all([
    settle("db", async () => (await checks.db(), true), timeoutMs),
    settle("redis", async () => (await checks.redis(), true), timeoutMs),
    settle("outbox", () => checks.outboxLagSeconds(), timeoutMs),
  ]);

  const result: Readiness = {
    status: "ok",
    db: db ? "ok" : "fail",
    redis: redis ? "ok" : "fail",
    outboxLagSeconds: lag,
  };
  if (result.db === "fail" || result.redis === "fail" || lag === null || lag > OUTBOX_MAX_LAG_SECONDS) {
    result.status = "degraded";
  }
  return result;
}

let memo: { at: number; value: Promise<Readiness> } | undefined;

/** `checkReadiness` with a short shared result, so anonymous callers cannot turn a probe into database load. */
export function readiness(now: number = Date.now()): Promise<Readiness> {
  if (memo && now - memo.at < RESULT_TTL_MS) return memo.value;
  memo = { at: now, value: checkReadiness() };
  return memo.value;
}

/** For tests: forget the shared result. */
export function resetReadinessCache(): void {
  memo = undefined;
}

