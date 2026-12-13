import "server-only";
import type { Redis } from "@upstash/redis";

/**
 * Better Auth's `secondaryStorage` on Upstash Redis. Better Auth uses it for rate-limit counters, and for
 * sessions as a cache in front of the database (the database stays the source of truth).
 *
 * Better Auth 1.7 asks for two operations beyond get, set and delete, because a distributed limit cannot be
 * built from a read and a write: `increment` (an atomic counter whose expiry is set once, when it is created)
 * and `getAndDelete`. Keys are namespaced so they cannot collide with the telemetry counters in the same Redis.
 */

const PREFIX = "ba:";

/** INCR, and set the expiry only when the counter was just created, in one atomic step. */
const INCREMENT_SCRIPT = `
local value = redis.call("INCR", KEYS[1])
if value == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
return value
`;

export type SecondaryStorage = {
  get: (key: string) => Promise<string | null>;
  getAndDelete: (key: string) => Promise<string | null>;
  increment: (key: string, ttl: number) => Promise<number>;
  set: (key: string, value: string, ttl?: number) => Promise<void>;
  delete: (key: string) => Promise<void>;
};

/** Upstash parses JSON on read; Better Auth stores JSON text and expects text back. */
function asText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function createSecondaryStorage(redis: Redis): SecondaryStorage {
  return {
    get: async (key) => asText(await redis.get(PREFIX + key)),
    getAndDelete: async (key) => asText(await redis.getdel(PREFIX + key)),
    increment: async (key, ttl) => Number(await redis.eval(INCREMENT_SCRIPT, [PREFIX + key], [String(Math.max(1, Math.trunc(ttl)))])),
    set: async (key, value, ttl) => {
      if (ttl !== undefined && ttl > 0) await redis.set(PREFIX + key, value, { ex: Math.trunc(ttl) });
      else await redis.set(PREFIX + key, value);
    },
    delete: async (key) => {
      await redis.del(PREFIX + key);
    },
  };
}
