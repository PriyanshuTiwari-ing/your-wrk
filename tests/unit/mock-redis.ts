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

/** Plain keys, for Better Auth's secondary storage: value and expiry (epoch ms, 0 = none). */
const strings = new Map<string, { value: unknown; expiresAt: number }>();

function live(key: string, now: number) {
  const entry = strings.get(key);
  if (entry && entry.expiresAt !== 0 && entry.expiresAt <= now) strings.delete(key);
  return strings.get(key);
}

class MockRedis {
  get(key: string): Promise<unknown> {
    return Promise.resolve(live(key, Date.now())?.value ?? null);
  }

  set(key: string, value: unknown, options?: { ex?: number }): Promise<string> {
    strings.set(key, { value, expiresAt: options?.ex ? Date.now() + options.ex * 1000 : 0 });
    return Promise.resolve("OK");
  }

  del(key: string): Promise<number> {
    return Promise.resolve(strings.delete(key) ? 1 : 0);
  }

  getdel(key: string): Promise<unknown> {
    const entry = live(key, Date.now());
    strings.delete(key);
    return Promise.resolve(entry?.value ?? null);
  }

  async eval(script: string, keys: string[], args: unknown[]): Promise<unknown> {
    redisState.evalCalls += 1;
    // Better Auth's atomic counter: INCR, and EXPIRE only when the counter was just created.
    if (script.includes('redis.call("INCR"')) {
      const key = keys[0] ?? "";
      const now = Date.now();
      const entry = live(key, now);
      const value = Number(entry?.value ?? 0) + 1;
      strings.set(key, { value, expiresAt: entry ? entry.expiresAt : now + Number(args[0]) * 1000 });
      return value;
    }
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
  strings.clear();
  buckets.clear();
  redisState.mode = "ok";
  redisState.delayMs = 0;
  redisState.evalCalls = 0;
  redisState.keysSeen.clear();
}
