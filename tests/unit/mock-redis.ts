/**
 * In-memory stand-in for the Upstash client, swapped in for `@/lib/redis` by hooks.mjs.
 * The real @upstash/ratelimit runs unchanged against it; only the two Lua scripts it
 * sends (single-region sliding window and token bucket) are re-implemented here,
 * line for line from @upstash/ratelimit 2.2.4, so limits behave like the real thing.
 */

type Hash = { value: number; expiresAt: number };

export const redisState = {
  /** "ok" answers, "error" rejects like a Redis outage, "slow" answers after `delayMs`. */
  mode: "ok" as "ok" | "error" | "slow",
  delayMs: 0,
  evalCalls: 0,
  /** Every key the limiter ever wrote or read, to prove no raw IP reaches Redis. */
  keysSeen: new Set<string>(),
};

const counters = new Map<string, Hash>();
const buckets = new Map<string, { refilledAt: number; tokens: number }>();

function counter(key: string, now: number): number {
  const entry = counters.get(key);
  if (!entry || entry.expiresAt <= now) return 0;
  return entry.value;
}

/** slidingWindow: KEYS [current, previous], ARGV [tokens, now, window, incrementBy]. */
function slidingWindow(keys: string[], args: number[]): [number, number] {
  const [currentKey = "", previousKey = ""] = keys;
  const [tokens = 0, now = 0, windowMs = 1, incrementBy = 1] = args;

  const current = counter(currentKey, now);
  const previous = Math.floor((1 - (now % windowMs) / windowMs) * counter(previousKey, now));
  if (incrementBy > 0 && previous + current >= tokens) return [-1, tokens];

  const value = current + incrementBy;
  const existing = counters.get(currentKey);
  // PEXPIRE is only set when the key is created (INCRBY returned exactly incrementBy).
  const expiresAt = existing && existing.expiresAt > now ? existing.expiresAt : now + windowMs * 2 + 1000;
  counters.set(currentKey, { value, expiresAt });
  return [tokens - (value + previous), tokens];
}

/** tokenBucket: KEYS [identifier], ARGV [maxTokens, interval, refillRate, now, incrementBy]. */
function tokenBucket(keys: string[], args: number[]): [number, number, number] {
  const [key = ""] = keys;
  const [maxTokens = 0, interval = 1, refillRate = 1, now = 0, incrementBy = 1] = args;

  let bucket = buckets.get(key);
  let refilledAt = bucket?.refilledAt ?? now;
  let tokens = bucket?.tokens ?? maxTokens;

  if (now >= refilledAt + interval) {
    const refills = Math.floor((now - refilledAt) / interval);
    tokens = Math.min(maxTokens, tokens + refills * refillRate);
    refilledAt += refills * interval;
  }
  if (incrementBy > 0 && tokens < incrementBy) return [-1, refilledAt + interval, maxTokens];

  const remaining = tokens - incrementBy;
  bucket = { refilledAt, tokens: remaining };
  buckets.set(key, bucket);
  return [remaining, refilledAt + interval, maxTokens];
}

class MockRedis {
  async eval(_script: string, keys: string[], args: unknown[]): Promise<unknown> {
    redisState.evalCalls += 1;
    for (const key of keys) redisState.keysSeen.add(key);

    if (redisState.mode === "error") throw new Error("ECONNREFUSED mock redis is down");
    if (redisState.mode === "slow") await new Promise((resolve) => setTimeout(resolve, redisState.delayMs));

    const numbers = args.map(Number);
    // The two scripts are told apart by arity: 4 arguments is the sliding window, 5 the token bucket.
    return Promise.resolve(args.length === 4 ? slidingWindow(keys, numbers) : tokenBucket(keys, numbers));
  }
}

const redis = new MockRedis();

export function getRedis(): MockRedis {
  return redis;
}

/** Clears limiter state between tests. */
export function resetRedis(): void {
  counters.clear();
  buckets.clear();
  redisState.mode = "ok";
  redisState.delayMs = 0;
  redisState.evalCalls = 0;
  redisState.keysSeen.clear();
}
