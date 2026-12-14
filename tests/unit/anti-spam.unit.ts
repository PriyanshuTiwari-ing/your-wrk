import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { before, describe, it } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { AppError } from "@/server/errors";
import { assertHuman } from "@/server/security/anti-spam";
import type * as ClientIpModule from "@/server/security/client-ip";

Object.assign(process.env, dummyEnv);
let mod: typeof ClientIpModule;
before(async () => {
  mod = await import("@/server/security/client-ip");
});

const NOW = 1_800_000_000_000;
const code = (c: string) => (e: unknown) => e instanceof AppError && e.code === c;

describe("assertHuman", () => {
  it("passes a form filled in after 3 s", () => { assertHuman({ startedAt: NOW - 3000 }, NOW); });
  it("passes an empty honeypot", () => { assertHuman({ website: "", startedAt: NOW - 10_000 }, NOW); });
  it("rejects a filled honeypot as SPAM", () => {
    assert.throws(() => { assertHuman({ website: "x", startedAt: NOW - 10_000 }, NOW); }, code("SPAM"));
  });
  it("rejects a submission under 3 s as SPAM", () => {
    assert.throws(() => { assertHuman({ startedAt: NOW - 2999 }, NOW); }, code("SPAM"));
    assert.throws(() => { assertHuman({ startedAt: NOW }, NOW); }, code("SPAM"));
  });
  it("rejects a start older than 24 h, or more than 60 s in the future, as VALIDATION", () => {
    assert.throws(() => { assertHuman({ startedAt: NOW - 86_400_001 }, NOW); }, code("VALIDATION"));
    assert.throws(() => { assertHuman({ startedAt: NOW + 60_001 }, NOW); }, code("VALIDATION"));
    assert.throws(() => { assertHuman({ startedAt: NOW + 30_000 }, NOW); }, code("SPAM"));
  });
});

describe("client ip", () => {
  it("prefers x-real-ip, then the first x-forwarded-for entry, then 0.0.0.0", () => {
    const ip = (h: Record<string, string>) => mod.getClientIp(new Headers(h));
    assert.equal(ip({ "x-real-ip": "203.0.113.5", "x-forwarded-for": "198.51.100.1" }), "203.0.113.5");
    assert.equal(ip({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }), "198.51.100.1");
    assert.equal(ip({}), "0.0.0.0");
  });

  it("hashes with HMAC-SHA-256 under IP_HASH_SECRET, to 64 hex characters, never the raw ip", async () => {
    const hash = await mod.hashIp("203.0.113.5");
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.equal(hash, createHmac("sha256", dummyEnv.IP_HASH_SECRET).update("203.0.113.5").digest("hex"));
    assert.notEqual(hash, await mod.hashIp("203.0.113.6"));
    assert.ok(!hash.includes("203.0.113.5"));
  });
});
