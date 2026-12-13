import "server-only";
import { logger } from "@/lib/log/logger";
import { getRedis } from "@/lib/redis";

/** 48 hours. A salt must never outlive this, in Redis or anywhere else. */
export const SALT_TTL_SECONDS = 172_800;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Keeps the stored value from ever being valid JSON, which the Upstash client would deserialise. */
const VALUE_PREFIX = "v1.";
const TIMEOUT_MS = 500;

/** The current UTC day as YYYY-MM-DD. */
export function utcDay(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function assertDay(day: string): void {
  const valid = DAY.test(day) && new Date(`${day}T00:00:00Z`).toISOString().startsWith(day);
  if (!valid) throw new RangeError("day must be a real calendar date formatted YYYY-MM-DD");
}

function randomSalt(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(new Error("redis timeout")); }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => { clearTimeout(timer); });
}

let warned = false;
function warnOnce(message: string) {
  if (warned) return;
  warned = true;
  logger.warn({ component: "telemetry_salt" }, message);
}

/**
 * The salt for one UTC day, shared by every server instance. The first caller
 * of the day stores a random 32-byte value with `SET salt:<day> NX EX 172800`;
 * everyone then reads it back, so concurrent callers all get the winner's value.
 *
 * Returns null, never a made-up salt, when Redis is not configured, slow or
 * failing: callers must then record nothing. A key that already exists without
 * an expiry, or with one longer than 48 hours, is corrected before the salt is
 * handed out, so no salt can persist past 48 hours.
 */
export async function dailySalt(day: string): Promise<string | null> {
  assertDay(day);

  const redis = getRedis();
  if (!redis) {
    warnOnce("Redis is not configured; no salt available");
    return null;
  }

  const key = `salt:${day}`;
  try {
    const [, stored, ttl] = await withTimeout(
      redis
        .pipeline()
        .set(key, VALUE_PREFIX + randomSalt(), { nx: true, ex: SALT_TTL_SECONDS })
        .get<string>(key)
        .ttl(key)
        .exec<[string | null, string | null, number]>(),
      TIMEOUT_MS,
    );

    if (typeof stored !== "string" || !stored.startsWith(VALUE_PREFIX)) {
      warnOnce("salt key is missing or holds an unexpected value");
      return null;
    }
    if (ttl < 0 || ttl > SALT_TTL_SECONDS) {
      await withTimeout(redis.expire(key, SALT_TTL_SECONDS), TIMEOUT_MS);
    }
    return stored.slice(VALUE_PREFIX.length);
  } catch {
    warnOnce("Redis request failed; no salt available");
    return null;
  }
}
