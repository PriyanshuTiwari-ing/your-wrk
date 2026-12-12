import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { before, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { redisState, resetRedis } from "@/tests/unit/mock-redis";

/** Written before any app module loads: env.ts parses process.env on import. */
const SECRET = "test-secret-0123456789-abcdefghijklmnop"; // 39 characters
process.env["RATE_LIMIT_SECRET"] = SECRET;
process.env["UPSTASH_REDIS_REST_URL"] = "https://mock.upstash.io";
process.env["UPSTASH_REDIS_REST_TOKEN"] = "mock-token";

let proxy: (request: NextRequest) => Promise<Response>;
let clientKey: (request: Request) => Promise<string>;
let clientIp: (headers: Headers) => string;

before(async () => {
  ({ proxy } = await import("@/proxy"));
  ({ clientKey, clientIp } = await import("@/lib/security/client-key"));
});

beforeEach(() => {
  resetRedis();
});

/** Each test uses its own addresses, so the limiter's module-level block cache never carries over. */
let nextHost = 1;
const freshIp = () => `203.0.113.${String(nextHost++)}`;

function call(method: string, path: string, ip: string, extra: Record<string, string> = {}) {
  return proxy(new NextRequest(`http://localhost:3000${path}`, { method, headers: { "x-real-ip": ip, ...extra } }));
}

describe("proxy: requests within the limit", () => {
  it("pass with RateLimit-Limit, RateLimit-Remaining and RateLimit-Reset", async () => {
    const ip = freshIp();
    for (const remaining of [4, 3, 2, 1, 0]) {
      const response = await call("POST", "/api/contact", ip);
      assert.notEqual(response.status, 429);
      assert.equal(response.headers.get("RateLimit-Limit"), "5");
      assert.equal(response.headers.get("RateLimit-Remaining"), String(remaining));
      // Delta-seconds until the 10-minute window rolls over.
      const reset = Number(response.headers.get("RateLimit-Reset"));
      assert.ok(Number.isInteger(reset) && reset >= 0 && reset <= 600, `RateLimit-Reset ${String(reset)}`);
    }
  });

  it("do not use the X-RateLimit-* names (the spec and this code use the standard RateLimit-* ones)", async () => {
    const response = await call("POST", "/api/contact", freshIp());
    assert.equal(response.headers.get("X-RateLimit-Limit"), null);
  });
});

describe("proxy: requests over the limit", () => {
  it("get 429 with Retry-After and a sanitized body", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) assert.notEqual((await call("POST", "/api/contact", ip)).status, 429);

    const blocked = await call("POST", "/api/contact", ip);
    assert.equal(blocked.status, 429);
    const retryAfter = Number(blocked.headers.get("Retry-After"));
    assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 600, `Retry-After ${String(retryAfter)}`);
    assert.equal(blocked.headers.get("RateLimit-Limit"), "5");
    assert.equal(blocked.headers.get("RateLimit-Remaining"), "0");
    assert.equal(blocked.headers.get("Cache-Control"), "no-store");
    // Nothing about the key, the limiter or Redis in the body.
    assert.deepEqual(await blocked.json(), { error: "rate_limited" });
  });

  it("keep blocking until the window moves, and only for that client", async () => {
    const [noisy, quiet] = [freshIp(), freshIp()];
    for (let i = 0; i < 5; i++) await call("POST", "/api/contact", noisy);
    assert.equal((await call("POST", "/api/contact", noisy)).status, 429);
    assert.equal((await call("POST", "/api/contact", noisy)).status, 429);
    assert.notEqual((await call("POST", "/api/contact", quiet)).status, 429);
  });

  it("limits each route group on its own budget: contact 5, api 30, beacon 60 tokens", async () => {
    const cases = [
      { path: "/api/contact", allowed: 5 },
      { path: "/api/not-a-real-route", allowed: 30 },
      { path: "/api/csp-report", allowed: 60 },
      { path: "/api/rum", allowed: 60 },
      { path: "/api/collect", allowed: 60 },
    ];
    for (const { path, allowed } of cases) {
      const ip = freshIp();
      for (let i = 0; i < allowed; i++) {
        assert.notEqual((await call("POST", path, ip)).status, 429, `${path} request ${String(i + 1)}`);
      }
      assert.equal((await call("POST", path, ip)).status, 429, `${path} request ${String(allowed + 1)}`);
    }
  });

  it("applies to PUT, PATCH and DELETE as well as POST", async () => {
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const ip = freshIp();
      for (let i = 0; i < 5; i++) await call(method, "/api/contact", ip);
      assert.equal((await call(method, "/api/contact", ip)).status, 429, method);
    }
  });
});

describe("proxy: safe methods", () => {
  it("GET, HEAD and OPTIONS pass through unthrottled, with no headers and no Redis call", async () => {
    const ip = freshIp();
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      for (let i = 0; i < 100; i++) {
        const response = await call(method, "/api/contact", ip);
        assert.notEqual(response.status, 429);
        assert.equal(response.headers.get("RateLimit-Limit"), null);
      }
    }
    assert.equal(redisState.evalCalls, 0);
  });

  it("do not use up the budget of later POSTs", async () => {
    const ip = freshIp();
    for (let i = 0; i < 50; i++) await call("GET", "/api/contact", ip);
    assert.equal((await call("POST", "/api/contact", ip)).headers.get("RateLimit-Remaining"), "4");
  });
});

describe("proxy: client identity", () => {
  it("counts clients separately, and reads the first x-forwarded-for entry when x-real-ip is absent", async () => {
    const [first, second] = [freshIp(), freshIp()];
    const viaForwarded = (ip: string) =>
      proxy(new NextRequest("http://localhost:3000/api/contact", { method: "POST", headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } }));
    for (let i = 0; i < 5; i++) await viaForwarded(first);
    assert.equal((await viaForwarded(first)).status, 429);
    assert.notEqual((await viaForwarded(second)).status, 429);
  });

  it("never sends a raw IP, or anything derived without the secret, to Redis", async () => {
    const ip = freshIp();
    await call("POST", "/api/contact", ip);
    assert.ok(redisState.keysSeen.size > 0);
    for (const key of redisState.keysSeen) {
      assert.ok(!key.includes(ip), `key ${key} contains the IP`);
      assert.match(key, /^rl:contact:[A-Za-z0-9_-]{22}:\d+$/);
    }
  });
});

describe("proxy: fail-open", () => {
  it("lets the request through, without headers, when Redis is down", async () => {
    redisState.mode = "error";
    const response = await call("POST", "/api/contact", freshIp());
    assert.notEqual(response.status, 429);
    assert.equal(response.headers.get("RateLimit-Limit"), null);
  });

  it("lets the request through when Redis answers slower than the 400 ms timeout", async () => {
    redisState.mode = "slow";
    redisState.delayMs = 1500;
    const started = Date.now();
    const response = await call("POST", "/api/contact", freshIp());
    assert.ok(Date.now() - started < 1200, "did not wait for the slow Redis");
    assert.notEqual(response.status, 429);
    assert.equal(response.headers.get("RateLimit-Limit"), null);
  });
});

describe("client key (lib/security/client-key.ts)", () => {
  const withHeaders = (headers: Record<string, string>) => new Request("http://localhost/", { headers });

  it("is 22 base64url characters, stable per IP and different between IPs", async () => {
    const a = await clientKey(withHeaders({ "x-real-ip": "198.51.100.7" }));
    assert.match(a, /^[A-Za-z0-9_-]{22}$/);
    assert.equal(a, await clientKey(withHeaders({ "x-real-ip": "198.51.100.7" })));
    assert.notEqual(a, await clientKey(withHeaders({ "x-real-ip": "198.51.100.8" })));
    assert.ok(!a.includes("198.51.100.7"));
  });

  it("reads x-real-ip first, then the first x-forwarded-for entry, then 0.0.0.0", () => {
    assert.equal(clientIp(new Headers({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" })), "1.1.1.1");
    assert.equal(clientIp(new Headers({ "x-forwarded-for": "2.2.2.2, 3.3.3.3" })), "2.2.2.2");
    assert.equal(clientIp(new Headers()), "0.0.0.0");
  });
});

describe("RATE_LIMIT_SECRET validation (env.ts, run by `npm run check:env`)", () => {
  const checkEnv = (secret: string) =>
    spawnSync(
      process.execPath,
      ["--conditions=react-server", "--experimental-strip-types", "--no-warnings", "scripts/check-env.mjs"],
      {
        // A clean environment: no inherited variables that could mask or add a failure.
        env: {
          NODE_ENV: "test",
          PATH: process.env["PATH"] ?? "",
          RATE_LIMIT_SECRET: secret,
          UPSTASH_REDIS_REST_URL: "https://mock.upstash.io",
          UPSTASH_REDIS_REST_TOKEN: "mock-token",
        },
        encoding: "utf8",
      },
    );

  it("rejects a secret of 31 characters", () => {
    const result = checkEnv("x".repeat(31));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /RATE_LIMIT_SECRET/);
  });

  it("accepts a secret of exactly 32 characters", () => {
    const result = checkEnv("x".repeat(32));
    assert.equal(result.status, 0, result.stderr);
  });
});
