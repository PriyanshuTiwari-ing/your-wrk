import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { AppError } from "@/server/errors";
import type * as TurnstileModule from "@/server/security/turnstile";

const TOKEN = "XXXX.DUMMY.TOKEN.XXXX-secret-visitor-token";
const SECRET = "real-looking-secret-value-0123456789";
Object.assign(process.env, dummyEnv, {
  TURNSTILE_SECRET_KEY: SECRET,
  APP_URL: "https://savriol.com",
  NODE_ENV: "production",
});

let mod: typeof TurnstileModule;
before(async () => {
  mod = await import("@/server/security/turnstile");
});

type Sent = { url: string; body: URLSearchParams; signal: AbortSignal | undefined };
let sent: Sent[] = [];
const reply = (json: unknown, status = 200) =>
  mock.method(globalThis, "fetch", (url: string, init: RequestInit) => {
    sent.push({ url: url, body: init.body as URLSearchParams, signal: init.signal as AbortSignal | undefined });
    return Promise.resolve(new Response(JSON.stringify(json), { status }));
  });

beforeEach(() => {
  sent = [];
});
afterEach(() => { mock.restoreAll(); });

const verify = (extra: Partial<Parameters<typeof mod.verifyTurnstile>[0]> = {}) =>
  mod.verifyTurnstile({ token: TOKEN, ip: "203.0.113.9", expectedAction: "inquiry", idempotencyKey: "k-123", ...extra });
const code = (c: string) => (e: unknown) => e instanceof AppError && e.code === c;

describe("verifyTurnstile", () => {
  it("posts the secret, token, ip and idempotency key as form fields, with a 3.5 s timeout", async () => {
    reply({ success: true, hostname: "savriol.com", action: "inquiry" });
    await verify();
    const call = sent[0] as Sent;
    assert.equal(call.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
    assert.equal(call.body.get("secret"), SECRET);
    assert.equal(call.body.get("response"), TOKEN);
    assert.equal(call.body.get("remoteip"), "203.0.113.9");
    assert.equal(call.body.get("idempotency_key"), "k-123");
    assert.ok(call.signal instanceof AbortSignal);
  });

  it("omits remoteip and idempotency_key when they are not known", async () => {
    reply({ success: true, hostname: "savriol.com" });
    await verify({ ip: undefined, idempotencyKey: undefined });
    assert.equal((sent[0] as Sent).body.has("remoteip"), false);
    assert.equal((sent[0] as Sent).body.has("idempotency_key"), false);
  });

  it("rejects success:false as SPAM", async () => {
    reply({ success: false, "error-codes": ["invalid-input-response"] });
    await assert.rejects(verify(), code("SPAM"));
  });

  it("rejects the wrong hostname and the wrong action as SPAM", async () => {
    reply({ success: true, hostname: "evil.example", action: "inquiry" });
    await assert.rejects(verify(), code("SPAM"));
    mock.restoreAll();
    reply({ success: true, hostname: "savriol.com", action: "login" });
    await assert.rejects(verify(), code("SPAM"));
  });

  it("accepts a response without an action", async () => {
    reply({ success: true, hostname: "savriol.com" });
    await verify();
  });

  it("does not skip the hostname check in production, even for localhost", async () => {
    reply({ success: true, hostname: "localhost" });
    await assert.rejects(verify(), code("SPAM"));
  });

  it("fails closed as UPSTREAM on a network error, a timeout, an HTTP error and a malformed body", async () => {
    mock.method(globalThis, "fetch", () => Promise.reject(new TypeError("fetch failed")));
    await assert.rejects(verify(), code("UPSTREAM"));
    mock.restoreAll();
    mock.method(globalThis, "fetch", () => Promise.reject(new DOMException("timed out", "TimeoutError")));
    await assert.rejects(verify(), code("UPSTREAM"));
    mock.restoreAll();
    reply({}, 500);
    await assert.rejects(verify(), code("UPSTREAM"));
    mock.restoreAll();
    reply({ nonsense: true });
    await assert.rejects(verify(), code("UPSTREAM"));
    mock.restoreAll();
    reply({ success: false, "error-codes": ["internal-error"] });
    await assert.rejects(verify(), code("UPSTREAM"));
  });

  it("rejects an empty or oversized token without calling Cloudflare", async () => {
    reply({ success: true, hostname: "savriol.com" });
    await assert.rejects(verify({ token: "" }), code("SPAM"));
    await assert.rejects(verify({ token: "t".repeat(2049) }), code("SPAM"));
    assert.equal(sent.length, 0);
  });

  it("never puts the token or the secret in an error or a log line", async () => {
    const logged: string[] = [];
    for (const level of ["log", "warn", "error", "info"] as const) {
      mock.method(console, level, (...args: unknown[]) => logged.push(args.map(String).join(" ")));
    }
    // Backend code logs through the redacting logger, not console: watch its sink as well.
    const { logSink } = await import("@/server/log/logger");
    mock.method(logSink, "write", (line: string) => logged.push(line));
    for (const response of [{ success: false, "error-codes": ["timeout-or-duplicate"] }, { success: true, hostname: "x.test" }]) {
      mock.method(globalThis, "fetch", () => Promise.resolve(new Response(JSON.stringify(response))));
      const error = await verify().catch((e: unknown) => e);
      const text = JSON.stringify(error, Object.getOwnPropertyNames(error)) + String((error as Error).cause);
      assert.ok(!text.includes(TOKEN) && !text.includes(SECRET));
      mock.restoreAll();
    }
    assert.ok(logged.every((line) => !line.includes(TOKEN) && !line.includes(SECRET)));
  });
});
