import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";

const flags = ["--conditions=react-server", "--experimental-strip-types", "--no-warnings", "--input-type=module"];

/** Runs `code` in a fresh Node process whose environment is exactly `vars` (plus PATH). */
function run(vars: Record<string, string>, code: string) {
  const result = spawnSync(process.execPath, [...flags, "-e", code], {
    env: { NODE_ENV: "test", PATH: process.env["PATH"] ?? "", ...vars },
    cwd: new URL("../../", import.meta.url),
    encoding: "utf8",
  });
  return { status: result.status, out: result.stdout.trim(), err: result.stderr.trim() };
}

const check = `import("./env.ts").then((m) => { try { m.getEnv(); console.log("OK"); } catch (e) { console.log(e.message); } });`;
const checkClient = `import("./env.client.ts").then((m) => { try { m.getClientEnv(); console.log("OK"); } catch (e) { console.log(e.message); } });`;

const serverKeys = Object.keys(dummyEnv).filter((key) => !key.startsWith("NEXT_PUBLIC_"));
const without = (key: string) => Object.fromEntries(Object.entries(dummyEnv).filter(([k]) => k !== key));

describe("server environment (env.ts)", () => {
  it("accepts the complete dummy configuration", () => {
    assert.equal(run(dummyEnv, check).out, "OK");
  });

  for (const key of serverKeys) {
    it(`requires ${key}, and the error names it`, () => {
      const { out } = run(without(key), check);
      assert.match(out, /^Invalid environment configuration\./);
      assert.ok(out.includes(key), `message does not name ${key}: ${out}`);
    });
  }

  it("treats an empty string as not set", () => {
    const { out } = run({ ...dummyEnv, APP_URL: "" }, check);
    assert.ok(out.includes("APP_URL"));
  });

  const malformed: Array<[string, string]> = [
    ["APP_URL", "not a url"],
    ["DATABASE_URL", "not a url"],
    ["DATABASE_URL_AUTH", "not a url"],
    ["DATABASE_URL_MIGRATE", "not a url"],
    ["UPSTASH_REDIS_REST_URL", "not a url"],
    ["UPSTASH_REDIS_REST_TOKEN", "short"],
    ["RESEND_API_KEY", "missing-the-prefix"],
    ["RESEND_WEBHOOK_SECRET", "missing-the-prefix"],
    ["FOUNDER_EMAIL", "not-an-email"],
    ["TURNSTILE_SECRET_KEY", "short"],
    ["BETTER_AUTH_SECRET", "x".repeat(31)],
    ["BETTER_AUTH_URL", "not a url"],
    ["R2_PUBLIC_BASE_URL", "not a url"],
    ["CRON_SECRET", "x".repeat(31)],
    ["IP_HASH_SECRET", "x".repeat(31)],
    ["LOG_LEVEL", "verbose"],
  ];
  for (const [key, value] of malformed) {
    it(`rejects a malformed ${key}`, () => {
      assert.ok(run({ ...dummyEnv, [key]: value }, check).out.includes(key));
    });
  }

  it("accepts the 32-character minimum for the secrets", () => {
    const secrets = { BETTER_AUTH_SECRET: "x".repeat(32), CRON_SECRET: "y".repeat(32), IP_HASH_SECRET: "z".repeat(32) };
    assert.equal(run({ ...dummyEnv, ...secrets }, check).out, "OK");
  });

  it("never puts a value in the error message", () => {
    const sentinel = "SENTINEL-VALUE-must-not-appear-1234567890";
    const { out, err } = run({ ...dummyEnv, RESEND_API_KEY: sentinel, BETTER_AUTH_SECRET: sentinel.slice(0, 5) }, check);
    assert.ok(out.includes("RESEND_API_KEY") && out.includes("BETTER_AUTH_SECRET"));
    assert.ok(!out.includes("SENTINEL") && !err.includes("SENTINEL"), "a value leaked");
  });

  it("lists each bad key once, in one message", () => {
    const { out } = run({ ...dummyEnv, APP_URL: "x", DATABASE_URL: "x", CRON_SECRET: "x" }, check);
    assert.equal(out.split("\n").length, 1);
    for (const key of ["APP_URL", "DATABASE_URL", "CRON_SECRET"]) assert.equal(out.split(key).length - 1, 1, key);
  });

  it("does not require the migration URL at runtime, and defaults LOG_LEVEL to info", () => {
    const code = `import("./env.ts").then((m) => { const e = m.getEnv(); console.log(e.DATABASE_URL_MIGRATE === undefined, e.LOG_LEVEL); });`;
    assert.equal(run(dummyEnv, code).out, "true info");
  });

  it("parses nothing at import time and memoizes after the first call", () => {
    const code = `
      process.env.APP_URL = "";                       // invalid, but nothing has parsed yet
      const m = await import("./env.ts");             // must not throw
      process.env.APP_URL = "http://localhost:3000";
      const first = m.getEnv();
      process.env.APP_URL = "";                       // later changes are ignored
      console.log(first === m.getEnv(), m.env.APP_URL);`;
    assert.equal(run(dummyEnv, code).out, "true http://localhost:3000");
  });

  it("keeps the legacy keys working until step 0.7", () => {
    const code = `import("./env.ts").then((m) => { const e = m.env; console.log(e.ANALYTICS_ENABLED, e.CSP_ENFORCE, e.SITE_HOST === undefined); });`;
    assert.equal(run(dummyEnv, code).out, "0 0 true");
  });

  it("requires SITE_HOST when analytics is on", () => {
    assert.ok(run({ ...dummyEnv, ANALYTICS_ENABLED: "1" }, check).out.includes("ANALYTICS_ENABLED"));
    assert.equal(run({ ...dummyEnv, ANALYTICS_ENABLED: "1", SITE_HOST: "savriol.com" }, check).out, "OK");
  });

  it("requires both contact addresses or neither", () => {
    assert.ok(run({ ...dummyEnv, CONTACT_FROM_EMAIL: "a@example.invalid" }, check).out.includes("CONTACT_FROM_EMAIL"));
    const both = { CONTACT_FROM_EMAIL: "a@example.invalid", CONTACT_TO_EMAIL: "b@example.invalid" };
    assert.equal(run({ ...dummyEnv, ...both }, check).out, "OK");
  });
});

describe("client environment (env.client.ts)", () => {
  const client = { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site-key", NEXT_PUBLIC_APP_URL: "http://localhost:3000" };

  it("accepts both public variables", () => {
    assert.equal(run(client, checkClient).out, "OK");
  });

  it("names every missing or malformed key and no value", () => {
    const { out } = run({ NEXT_PUBLIC_APP_URL: "SENTINEL not a url" }, checkClient);
    assert.ok(out.includes("NEXT_PUBLIC_TURNSTILE_SITE_KEY") && out.includes("NEXT_PUBLIC_APP_URL"));
    assert.ok(!out.includes("SENTINEL"));
  });

  it("does not read the server-only variables", () => {
    assert.equal(run({ ...dummyEnv, ...client }, checkClient).out, "OK");
    assert.ok(!run({ DATABASE_URL: "postgres://x" }, checkClient).out.includes("DATABASE_URL"));
  });
});

describe(".env.example", () => {
  const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

  it("documents every variable that env.ts and env.client.ts read, and nothing else", () => {
    // Comments mention variable names too; NODE_ENV is set by Next.js, not by the operator.
    const strip = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const code = strip(`${read("env.ts")}\n${read("env.client.ts")}`);
    const names = (text: string, pattern: RegExp) => new Set([...text.matchAll(pattern)].map((m) => m[1] ?? ""));
    const used = names(code, /process\.env(?:\["|\.)([A-Z][A-Z0-9_]+)/g);
    used.delete("NODE_ENV");
    const documented = names(read(".env.example"), /^([A-Z][A-Z0-9_]+)=/gm);
    assert.deepEqual([...used].sort(), [...documented].sort());
  });

  it("ships no values: every assignment is empty, so no secret can be committed through it", () => {
    const assigned = read(".env.example")
      .split("\n")
      .filter((line) => /^[A-Z][A-Z0-9_]+=/.test(line));
    assert.ok(assigned.length > 20);
    for (const line of assigned) assert.match(line, /^[A-Z][A-Z0-9_]+=$/, `${line.split("=")[0] ?? ""} has a value`);
  });

  it("documents the Turnstile test keys as comments only", () => {
    const text = read(".env.example");
    for (const key of ["1x00000000000000000000AA", "1x0000000000000000000000000000000AA", "2x0000000000000000000000000000000AA"]) {
      const line = text.split("\n").find((l) => l.includes(key));
      assert.ok(line?.startsWith("#"), `${key} must appear only in a comment`);
    }
  });
});
