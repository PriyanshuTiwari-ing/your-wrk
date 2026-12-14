import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { before, beforeEach, describe, it } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { resetRedis } from "@/tests/unit/mock-redis";

Object.assign(process.env, dummyEnv, {
  NODE_ENV: "production",
  APP_URL: "https://savriol.com",
  BETTER_AUTH_URL: "https://savriol.com",
  DATABASE_URL_MIGRATE: "postgres://savriol_owner:migrate-only@127.0.0.1:5432/savriol",
});

let route: typeof import("@/app/api/auth/[...all]/route");
before(async () => {
  route = await import("@/app/api/auth/[...all]/route");
});
beforeEach(() => { resetRedis(); });

const call = (handler: (request: Request) => Promise<Response>, path: string, method: string, body?: unknown) =>
  handler(
    new Request(`https://savriol.com/api/auth${path}`, {
      method,
      headers: { "content-type": "application/json", origin: "https://savriol.com", "x-real-ip": "203.0.113.3" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );

describe("/api/auth route", () => {
  it("answers the health endpoint", async () => {
    assert.equal((await call(route.GET, "/ok", "GET")).status, 200);
  });

  it("has no public sign-up: the endpoint is refused", async () => {
    const response = await call(route.POST, "/sign-up/email", "POST", { email: "x@y.z", password: "aaaaaaaaaaaa", name: "x" });
    assert.ok(response.status >= 400 && response.status < 500, String(response.status));
    assert.doesNotMatch(JSON.stringify(await response.json()), /"user"/);
  });

  it("does not let an unauthenticated caller create a user through the admin plugin", async () => {
    const response = await call(route.POST, "/admin/create-user", "POST", {
      email: "x@y.z",
      password: "aaaaaaaaaaaa",
      name: "x",
      role: "admin",
    });
    assert.equal(response.status, 401);
  });
});

describe("auth client", () => {
  it("is imported only by admin pages (nothing outside the admin tree uses it yet)", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (["node_modules", ".next", ".git", "tests", "docs"].includes(name)) continue;
        const path = `${dir}/${name}`;
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name) && /auth-client/.test(readFileSync(path, "utf8")) && !path.includes("/(admin)/") && !path.endsWith("lib/auth-client.ts")) {
          offenders.push(path);
        }
      }
    };
    walk(".");
    assert.deepEqual(offenders, []);
  });
});
