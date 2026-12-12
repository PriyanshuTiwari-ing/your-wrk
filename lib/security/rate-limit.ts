import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type LimiterName = "contact" | "beacon" | "api";

export type LimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
  /** Epoch milliseconds at which the window or bucket resets. */
  reset: number;
  /** False when nothing was actually enforced (not configured, timed out, Redis error): fail-open. */
  enforced: boolean;
};

const FAIL_OPEN: LimitResult = { success: true, limit: 0, remaining: 0, reset: 0, enforced: false };

/** One shared local block-cache. Safe across limiters because each limiter has its own prefix. */
const ephemeralCache = new Map<string, number>();

const BEACON_PATHS = ["/api/rum", "/api/collect", "/api/csp-report"];
const CONTACT_PATHS = ["/api/contact"];

const matches = (pathname: string, paths: string[]) =>
  paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));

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
  console.warn(`rate_limit: ${message}`);
}

let limiters: Record<LimiterName, Ratelimit> | null | undefined;

function getLimiters() {
  if (limiters !== undefined) return limiters;

  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    warnOnce("UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN not set; rate limiting is disabled");
    return (limiters = null);
  }

  // No SDK retries: a failing Redis must fail open quickly, not queue backoff.
  const redis = new Redis({ url, token, retry: false });
  const shared = { redis, ephemeralCache, timeout: 400, analytics: false } as const;

  return (limiters = {
    contact: new Ratelimit({ ...shared, prefix: "rl:contact", limiter: Ratelimit.slidingWindow(5, "10 m") }),
    beacon: new Ratelimit({ ...shared, prefix: "rl:beacon", limiter: Ratelimit.tokenBucket(30, "1 m", 60) }),
    api: new Ratelimit({ ...shared, prefix: "rl:api", limiter: Ratelimit.slidingWindow(30, "1 m") }),
  });
}

/** Consumes one unit for `key` on the named limiter. Never throws: any failure is fail-open. */
export async function limit(name: LimiterName, key: string): Promise<LimitResult> {
  const all = getLimiters();
  if (!all) return FAIL_OPEN;

  try {
    const result = await all[name].limit(key);
    // A timeout resolves as success with limit 0: not a real decision.
    if (result.reason === "timeout") {
      warnOnce("Redis did not answer within 400ms; failing open");
      return FAIL_OPEN;
    }
    return {
      success: result.success,
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
      enforced: true,
    };
  } catch {
    warnOnce("Redis request failed; failing open");
    return FAIL_OPEN;
  }
}
