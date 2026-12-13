import { Redis } from "@upstash/redis";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

/**
 * The real @upstash/ratelimit limiters against real Redis (redis:7 behind SRH's Upstash-compatible REST API),
 * through the app's own getRedis(), limit() and proxy(). Nothing is mocked. Every test uses keys of its own,
 * so the order of tests does not matter.
 *
 * Not covered here: behaviour while Redis is down. The limiters fail open on purpose (docs/backend/AUDIT.md),
 * which differs from what the plan for this step described; that policy is waiting on a decision.
 */

let limit: typeof import("@/server/security/rate-limit").limit;
let limiterFor: typeof import("@/server/security/rate-limit").limiterFor;
let proxy: typeof import("@/proxy").proxy;
let redis: Redis;

const RUN = Math.random().toString(36).slice(2, 8);
let seq = 0;
const freshKey = (label: string) => `it-${RUN}-${label}-${seq++}`;
const secondsUntil = (reset: number) => Math.ceil((reset - Date.now()) / 1000);

beforeAll(async () => {
  const rest = inject("redisRest");
  /* eslint-disable no-restricted-properties -- test setup points the app at the container's real Redis */
  process.env["UPSTASH_REDIS_REST_URL"] = rest.url;
  process.env["UPSTASH_REDIS_REST_TOKEN"] = rest.token;
  /* eslint-enable no-restricted-properties */
  redis = new Redis(rest);
  ({ limit, limiterFor } = await import("@/server/security/rate-limit"));
  ({ proxy } = await import("@/proxy"));
});

afterAll(async () => {
  const keys = await redis.keys("rl:*");
  if (keys.length > 0) await redis.del(...keys);
});

describe("intake limiter (contact: 5 per 10 minutes)", () => {
  it("routes the intake endpoints to it", () => {
    expect(limiterFor("/api/inquiries")).toBe("contact");
    expect(limiterFor("/api/contact")).toBe("contact");
  });

  it("allows 5 requests, counting down, then rejects the 6th with a reset in the future", async () => {
    const key = freshKey("intake");
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await limit("contact", key));

    expect(results.slice(0, 5).map((r) => r.success)).toEqual([true, true, true, true, true]);
    expect(results.slice(0, 5).map((r) => r.remaining)).toEqual([4, 3, 2, 1, 0]);
    for (const r of results) {
      expect(r.enforced).toBe(true);
      expect(r.limit).toBe(5);
    }

    const rejected = results[5];
    expect(rejected?.success).toBe(false);
    expect(rejected?.remaining).toBe(0);
    // Retry-After is derived from reset: it must be positive, and no longer than the 10 minute window.
    const retryAfter = secondsUntil(rejected?.reset ?? 0);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(600);
  });

  it("keeps rejecting while the window is full", async () => {
    const key = freshKey("intake-full");
    for (let i = 0; i < 5; i++) await limit("contact", key);
    for (let i = 0; i < 3; i++) expect((await limit("contact", key)).success).toBe(false);
  });

  it("gives two different IP hashes independent budgets", async () => {
    const a = freshKey("ip-a");
    const b = freshKey("ip-b");
    for (let i = 0; i < 5; i++) expect((await limit("contact", a)).success).toBe(true);
    expect((await limit("contact", a)).success).toBe(false);

    const first = await limit("contact", b);
    expect(first).toMatchObject({ success: true, remaining: 4, enforced: true });
    // And A is still blocked after B spent some of its own budget.
    expect((await limit("contact", a)).success).toBe(false);
  });

  it("does not share budgets between limiters for the same key", async () => {
    const key = freshKey("shared-key");
    for (let i = 0; i < 5; i++) await limit("contact", key);
    expect((await limit("contact", key)).success).toBe(false);
    expect(await limit("api", key)).toMatchObject({ success: true, enforced: true });
  });

  it("holds under concurrency: 12 parallel requests on one key admit exactly 5", async () => {
    const key = freshKey("parallel");
    const results = await Promise.all(Array.from({ length: 12 }, () => limit("contact", key)));
    expect(results.filter((r) => r.success)).toHaveLength(5);
    expect(results.filter((r) => !r.success)).toHaveLength(7);
  });

  it("stores only the keyed hash it was given in Redis, never anything else", async () => {
    const key = freshKey("redis-keys");
    await limit("contact", key);
    const keys = await redis.keys(`rl:contact:${key}*`);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(k.startsWith(`rl:contact:${key}`)).toBe(true);
  });
});

describe("api limiter (30 per minute, sliding window)", () => {
  it("allows 30 and rejects the 31st", async () => {
    const key = freshKey("api");
    const results = await Promise.all(Array.from({ length: 31 }, () => limit("api", key)));
    expect(results.filter((r) => r.success)).toHaveLength(30);
    const rejected = results.find((r) => !r.success);
    expect(rejected).toBeDefined();
    expect(secondsUntil(rejected?.reset ?? 0)).toBeGreaterThan(0);
  });
});

describe("beacon limiter (token bucket)", () => {
  it("allows a burst up to the bucket size, then rejects", async () => {
    const key = freshKey("beacon");
    const results = await Promise.all(Array.from({ length: 70 }, () => limit("beacon", key)));
    expect(results.filter((r) => r.success)).toHaveLength(60);
    expect(results.filter((r) => !r.success)).toHaveLength(10);
  });
});

describe("proxy(): the 429 a visitor actually sees", () => {
  const post = (ip: string, path = "/api/inquiries") =>
    new NextRequest(`http://localhost:3000${path}`, { method: "POST", headers: { "x-real-ip": ip } });

  it("passes 5 POSTs with RateLimit headers, then answers 429 with Retry-After > 0", async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
    const responses = [];
    for (let i = 0; i < 6; i++) responses.push(await proxy(post(ip)));

    for (const [i, response] of responses.slice(0, 5).entries()) {
      expect(response.status).toBe(200);
      expect(response.headers.get("RateLimit-Limit")).toBe("5");
      expect(response.headers.get("RateLimit-Remaining")).toBe(String(4 - i));
    }

    const blocked = responses[5];
    expect(blocked?.status).toBe(429);
    expect(await blocked?.json()).toEqual({ error: "rate_limited" });
    expect(Number(blocked?.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(Number(blocked?.headers.get("RateLimit-Reset"))).toBeGreaterThan(0);
    expect(blocked?.headers.get("RateLimit-Remaining")).toBe("0");
    expect(blocked?.headers.get("Cache-Control")).toBe("no-store");
  });

  it("limits each client independently", async () => {
    const heavy = "203.0.113.201";
    const light = "203.0.113.202";
    for (let i = 0; i < 5; i++) await proxy(post(heavy));
    expect((await proxy(post(heavy))).status).toBe(429);
    expect((await proxy(post(light))).status).toBe(200);
  });

  it("never rate limits or redirects the health probes, even for requests that would be counted", async () => {
    const ip = "203.0.113.204";
    for (const path of ["/api/health", "/api/health/ready"]) {
      for (let i = 0; i < 12; i++) {
        const response = await proxy(post(ip, path));
        expect(response.status).toBe(200);
        expect(response.headers.get("RateLimit-Limit")).toBeNull();
        expect(response.headers.get("location")).toBeNull();
      }
    }
    // The same client is not throttled elsewhere either: the probes did not spend its budget.
    expect((await proxy(post(ip, "/api/inquiries"))).headers.get("RateLimit-Remaining")).toBe("4");
  });

  it("never rate limits safe methods or pages", async () => {
    const ip = "203.0.113.203";
    for (let i = 0; i < 8; i++) {
      const get = new NextRequest("http://localhost:3000/api/inquiries", { method: "GET", headers: { "x-real-ip": ip } });
      expect((await proxy(get)).status).toBe(200);
      const page = new NextRequest("http://localhost:3000/", { method: "POST", headers: { "x-real-ip": ip } });
      expect((await proxy(page)).status).toBe(200);
    }
  });
});
