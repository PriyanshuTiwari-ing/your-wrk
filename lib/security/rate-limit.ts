import { Ratelimit } from "@upstash/ratelimit";
import { env } from "@/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/log/logger";
import { getRedis } from "@/lib/redis";
import { clientKey } from "@/lib/security/client-key";

export type LimiterName =
  | "contact"
  | "beacon"
  | "api"
  | "intake"
  | "intake-global"
  | "admin-mutation"
  | "admin-api"
  | "webhook"
  | "cron";

/**
 * Limiters that fail CLOSED when Redis is down or slow (applyLimit answers 503
 * with Retry-After). Everything else fails open. Intake is closed because it
 * sends email and a Redis outage must not turn into an unmetered email quota.
 */
const FAIL_CLOSED: ReadonlySet<LimiterName> = new Set(["intake", "intake-global"]);

/** Retry-After for the 503 a fail-closed limiter returns. */
const UNAVAILABLE_RETRY_SECONDS = 30;

export type LimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
  /** Epoch milliseconds at which the window or bucket resets. */
  reset: number;
  /** False when nothing was actually enforced (not configured, timed out, Redis error): fail-open. */
  enforced: boolean;
  /** Why nothing was enforced, when `enforced` is false. */
  reason?: "unconfigured" | "timeout" | "error";
};

const failOpen = (reason: NonNullable<LimitResult["reason"]>): LimitResult => ({
  success: true,
  limit: 0,
  remaining: 0,
  reset: 0,
  enforced: false,
  reason,
});

/** One shared local block-cache. Safe across limiters because each limiter has its own prefix. */
const ephemeralCache = new Map<string, number>();

const BEACON_PATHS = ["/api/rum", "/api/collect", "/api/csp-report"];
const CONTACT_PATHS = ["/api/contact"];

const matches = (pathname: string, paths: string[]) =>
  paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));

/**
 * Routes that call `applyLimit` themselves. The proxy skips them: its generic
 * limiter would double-count and its RateLimit-* headers would overwrite the
 * route's own.
 */
const SELF_LIMITED_PATHS = ["/api/inquiries", "/api/webhooks"];

export const isSelfLimited = (pathname: string) => matches(pathname.replace(/\/+$/, "") || "/", SELF_LIMITED_PATHS);

export function limiterFor(pathname: string): LimiterName {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (matches(path, CONTACT_PATHS)) return "contact";
  if (matches(path, BEACON_PATHS)) return "beacon";
  return "api";
}

const warned = new Set<string>();
function warnOnce(message: string) {
  if (warned.has(message)) return;
  warned.add(message);
  logger.warn({ component: "rate_limit" }, message);
}

let limiters: Record<LimiterName, Ratelimit> | null | undefined;

function getLimiters() {
  if (limiters !== undefined) return limiters;

  const redis = getRedis();
  if (!redis) {
    warnOnce("UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN not set; rate limiting is disabled");
    return (limiters = null);
  }

  const shared = { redis, ephemeralCache, timeout: 400, analytics: false } as const;

  return (limiters = {
    contact: new Ratelimit({ ...shared, prefix: "rl:contact", limiter: Ratelimit.slidingWindow(5, "10 m") }),
    beacon: new Ratelimit({ ...shared, prefix: "rl:beacon", limiter: Ratelimit.tokenBucket(30, "1 m", 60) }),
    api: new Ratelimit({ ...shared, prefix: "rl:api", limiter: Ratelimit.slidingWindow(30, "1 m") }),
    // Per hashed IP.
    intake: new Ratelimit({ ...shared, prefix: "rl:intake", limiter: Ratelimit.slidingWindow(5, "10 m") }),
    // All IPs together: protects the downstream email quota.
    "intake-global": new Ratelimit({
      ...shared,
      prefix: "rl:intake-global",
      limiter: Ratelimit.slidingWindow(200, "1 m"),
    }),
    // Per admin user id.
    "admin-mutation": new Ratelimit({
      ...shared,
      prefix: "rl:admin-mutation",
      limiter: Ratelimit.slidingWindow(60, "1 m"),
    }),
    "admin-api": new Ratelimit({ ...shared, prefix: "rl:admin-api", limiter: Ratelimit.slidingWindow(120, "1 m") }),
    // Per provider.
    webhook: new Ratelimit({ ...shared, prefix: "rl:webhook", limiter: Ratelimit.slidingWindow(300, "1 m") }),
    // Global.
    cron: new Ratelimit({ ...shared, prefix: "rl:cron", limiter: Ratelimit.slidingWindow(12, "1 m") }),
  });
}

/**
 * Consumes one unit for `key` on the named limiter. Never throws: a failure is
 * reported as `enforced: false` with a `reason`, and the caller decides.
 * (proxy.ts fails open on that; `applyLimit` fails closed for intake.)
 */
export async function limit(name: LimiterName, key: string): Promise<LimitResult> {
  const all = getLimiters();
  if (!all) return failOpen("unconfigured");

  try {
    const result = await all[name].limit(key);
    // A timeout resolves as success with limit 0: not a real decision.
    if (result.reason === "timeout") {
      warnOnce("Redis did not answer within 400ms; not enforcing");
      return failOpen("timeout");
    }
    return {
      success: result.success,
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
      enforced: true,
    };
  } catch {
    warnOnce("Redis request failed; not enforcing");
    return failOpen("error");
  }
}

/**
 * Consumes one unit and throws instead of returning a verdict.
 *  - over the limit: AppError RATE_LIMITED (429) with `retryAfter` seconds and the RateLimit-* values
 *  - intake limiters, Redis failing or slow: AppError UNAVAILABLE (503), Retry-After 30
 *  - other limiters, Redis failing or slow: passes (fail-open)
 *  - Redis not configured: passes, except in production, where intake fails closed too
 *
 * Returns the result so a caller can add RateLimit-* headers to a success.
 * `key` is already privacy-safe: a hashed IP (`clientKey`), a user id, a
 * provider name, or a constant for global limiters.
 */
export async function applyLimit(name: LimiterName, key: string): Promise<LimitResult> {
  const result = await limit(name, key);

  if (!result.enforced) {
    const unconfiguredOk = result.reason === "unconfigured" && env.NODE_ENV !== "production";
    if (FAIL_CLOSED.has(name) && !unconfiguredOk) {
      throw new AppError("UNAVAILABLE", { retryAfter: UNAVAILABLE_RETRY_SECONDS });
    }
    return result;
  }

  if (!result.success) {
    // RateLimit-Reset and Retry-After are delta-seconds.
    const resetSeconds = Math.max(0, Math.ceil((result.reset - Date.now()) / 1000));
    throw new AppError("RATE_LIMITED", {
      retryAfter: Math.max(1, resetSeconds),
      rateLimit: { limit: result.limit, remaining: result.remaining, resetSeconds },
    });
  }
  return result;
}

/**
 * `applyLimit` keyed by the hashed client IP. A missing RATE_LIMIT_SECRET (so no
 * key can be made) is "not configured", handled like missing Redis: fail-closed
 * limiters refuse in production, everything else passes.
 */
export async function applyClientLimit(name: LimiterName, request: Request): Promise<LimitResult> {
  let key: string;
  try {
    key = await clientKey(request);
  } catch {
    warnOnce("RATE_LIMIT_SECRET not set; cannot key by client");
    if (FAIL_CLOSED.has(name) && env.NODE_ENV === "production") {
      throw new AppError("UNAVAILABLE", { retryAfter: UNAVAILABLE_RETRY_SECONDS });
    }
    return failOpen("unconfigured");
  }
  return applyLimit(name, key);
}
