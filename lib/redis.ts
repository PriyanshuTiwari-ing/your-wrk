import "server-only";
import { Redis } from "@upstash/redis";
import { env } from "@/env";

let client: Redis | null | undefined;

/**
 * The shared Upstash client, or null when Redis is not configured. Callers
 * decide what "not configured" means (the rate limiter fails open; telemetry
 * fails closed). No SDK retries: a failing Redis must fail quickly, not queue
 * backoff.
 */
export function getRedis(): Redis | null {
  if (client === undefined) {
    const url = env.UPSTASH_REDIS_REST_URL;
    const token = env.UPSTASH_REDIS_REST_TOKEN;
    client = url && token ? new Redis({ url, token, retry: false }) : null;
  }
  return client;
}
