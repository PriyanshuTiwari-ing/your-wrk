import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { afterEach, before, describe, it, mock } from "node:test";
import { createElement } from "react";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import type * as SendModule from "@/server/email/send";

const API_KEY = "re_unit_test_key_0123456789";
Object.assign(process.env, dummyEnv, { RESEND_API_KEY: API_KEY, EMAIL_FROM: "Priyanshu <hello@savriol.com>" });

let send: typeof SendModule;
before(async () => {
  send = await import("@/server/email/send");
});
afterEach(() => { mock.restoreAll(); });

const RECIPIENT = "visitor-private@example.com";
const BODY = "Private message body that must never be logged.";

describe("templates", () => {
  // The templates are TSX, which Node's type stripping cannot run, so they render in a tsx child process.
  const dir = mkdtempSync(`${tmpdir()}/email-preview-`);
  const run = spawnSync("npx", ["tsx", "scripts/email-preview.tsx", dir], { encoding: "utf8" });
  const file = (name: string) => readFileSync(`${dir}/${name}`, "utf8");

  it("render without errors", () => {
    assert.equal(run.status, 0, run.stderr);
    for (const name of ["client.html", "client.txt", "founder.html", "founder.txt"]) assert.ok(file(name).length > 100, name);
  });

  it("the client email uses only the first name", () => {
    assert.match(file("client.html"), /Thanks, Ada\./);
    assert.ok(!file("client.html").includes("Lovelace") && !file("client.txt").includes("Lovelace"));
    assert.match(file("client.txt"), /^Subject: Got your message/);
  });

  it("the founder email lists the fields and links to the admin lead", () => {
    const html = file("founder.html");
    assert.ok(html.includes("https://savriol.com/admin/leads/0b7a1a8e-2f3c-4d5e-8f90-123456789abc"));
    for (const value of ["ada@example.com", "Analytical Engines Ltd", "15k_50k", "March"]) assert.ok(html.includes(value), value);
    assert.match(file("founder.txt"), /Email: ada@example\.com/);
  });
});

type Call = { url: string; init: RequestInit };
const respond = (status: number, json: unknown, calls: Call[] = []) =>
  mock.method(globalThis, "fetch", (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(new Response(JSON.stringify(json), { status, headers: { "content-type": "application/json" } }));
  });
const input = () => ({
  to: RECIPIENT,
  subject: "Hello",
  react: createElement("p", null, BODY),
  text: BODY,
  idempotencyKey: "outbox-event-1",
  tags: { type: "client confirmation!", event: "inquiry.created" },
});

describe("sendEmail", () => {
  it("posts html and text with the idempotency key, a timeout signal and sanitised tags", async () => {
    const calls: Call[] = [];
    respond(200, { id: "email_123" }, calls);
    const result = await send.sendEmail(input());
    assert.deepEqual(result, { ok: true, id: "email_123" });
    const call = calls[0] as Call;
    assert.match(call.url, /api\.resend\.com\/emails$/);
    const headers = new Headers(call.init.headers);
    assert.equal(headers.get("idempotency-key"), "outbox-event-1");
    assert.ok(call.init.signal instanceof AbortSignal);
    const body = JSON.parse(call.init.body as string) as Record<string, unknown>;
    assert.equal(body["text"], BODY);
    assert.match(String(body["html"]), /<html/);
    assert.deepEqual(body["tags"], [
      { name: "type", value: "client_confirmation_" },
      { name: "event", value: "inquiry_created" },
    ]);
  });

  it("retries 429 and 5xx, not other 4xx", async () => {
    for (const [status, name, retryable] of [
      [429, "rate_limit_exceeded", true],
      [500, "application_error", true],
      [503, "application_error", true],
      [422, "validation_error", false],
      [403, "invalid_api_key", false],
      [400, "invalid_idempotent_request", false],
      [409, "concurrent_idempotent_requests", true],
    ] as const) {
      respond(status, { name, message: `secret detail for ${RECIPIENT}`, statusCode: status });
      const result = await send.sendEmail(input());
      assert.deepEqual(result, { ok: false, retryable, reason: name }, `${status} ${name}`);
      mock.restoreAll();
    }
  });

  it("treats a timeout and a network error as retryable, and never returns or logs addresses or bodies", async () => {
    const logged: string[] = [];
    for (const level of ["log", "warn", "error", "info"] as const) {
      mock.method(console, level, (...args: unknown[]) => logged.push(args.map(String).join(" ")));
    }
    // Backend code logs through the redacting logger, not console: watch its sink as well.
    const { logSink } = await import("@/server/log/logger");
    mock.method(logSink, "write", (line: string) => logged.push(line));
    mock.method(globalThis, "fetch", () => Promise.reject(new DOMException("timed out", "TimeoutError")));
    const timeout = await send.sendEmail(input());
    // The SDK catches fetch failures itself and reports them as application_error with no status.
    assert.deepEqual({ ...timeout, reason: "" }, { ok: false, retryable: true, reason: "" });
    mock.restoreAll();
    mock.method(globalThis, "fetch", () => Promise.reject(new TypeError(`fetch failed for ${RECIPIENT}`)));
    const network = await send.sendEmail(input());
    assert.deepEqual({ ...network, reason: "" }, { ok: false, retryable: true, reason: "" });
    const everything = JSON.stringify([timeout, network, logged]);
    assert.ok(!everything.includes(RECIPIENT) && !everything.includes(BODY) && !everything.includes(API_KEY));
  });

  it("isRetryable follows the status", () => {
    assert.equal(send.isRetryable(null, "x"), true);
    assert.equal(send.isRetryable(404, "not_found"), false);
  });
});
