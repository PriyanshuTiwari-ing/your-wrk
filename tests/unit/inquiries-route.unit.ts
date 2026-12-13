import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { buildCsp } from "@/server/security/csp";
import { userAgentFamily } from "@/server/security/user-agent";
import { fake, resetFake } from "@/tests/unit/mock-neon";

/**
 * The request checks that run before any database or Cloudflare call. The full path (Turnstile, the
 * transaction, replay, conflict) was exercised by hand against a real Postgres 16; see the sub-step notes.
 */
Object.assign(process.env, dummyEnv, {
  DATABASE_URL_MIGRATE: "postgres://savriol_owner:migrate-only@127.0.0.1:5432/savriol",
});

let POST: (request: Request) => Promise<Response>;
before(async () => {
  ({ POST } = await import("@/app/api/inquiries/route"));
});
beforeEach(() => {
  resetFake();
  mock.method(globalThis, "fetch", () => Promise.reject(new Error("no network in this test")));
});

const KEY = "k".repeat(20);
const body = (patch: Record<string, unknown> = {}) => ({
  name: "Ada Lovelace",
  email: "ada@example.com",
  message: "We need a fast marketing site and a small admin.",
  startedAt: Date.now() - 10_000,
  turnstileToken: "t".repeat(30),
  ...patch,
});
const post = (payload: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost/api/inquiries", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": KEY, ...headers },
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    }),
  );
const codeOf = async (response: Response) => ((await response.json()) as { code: string }).code;
const touchedNothing = () => {
  assert.equal(fake.queries.length, 0);
  assert.equal((globalThis.fetch as unknown as { mock: { callCount(): number } }).mock.callCount(), 0);
};

describe("POST /api/inquiries rejects early", () => {
  it("400 without an Idempotency-Key, or with a bad one", async () => {
    const missing = await post(body(), { "idempotency-key": "" });
    assert.equal(missing.status, 400);
    assert.equal(await codeOf(missing), "VALIDATION");
    assert.equal((await post(body(), { "idempotency-key": "short" })).status, 400);
    touchedNothing();
  });

  it("400 for {} and for unknown keys, with field details and no echo of the input", async () => {
    const empty = await post({});
    assert.equal(empty.status, 400);
    const extra = await post(body({ admin: true }));
    assert.equal(extra.status, 400);
    const text = JSON.stringify(await extra.json());
    assert.ok(!text.includes("ada@example.com"));
    touchedNothing();
  });

  it("415 for the wrong content type, 413 for a large body, 400 for invalid JSON", async () => {
    assert.equal((await post("x", { "content-type": "text/plain" })).status, 415);
    assert.equal((await post(body({ message: "m".repeat(20_000) }))).status, 413);
    assert.equal((await post("{not json")).status, 400);
    touchedNothing();
  });

  it("422 for a filled honeypot or a form submitted in under 3 seconds, 400 for an implausible start", async () => {
    assert.equal((await post(body({ website: "http://spam.example" }))).status, 422);
    assert.equal((await post(body({ startedAt: Date.now() - 500 }))).status, 422);
    assert.equal((await post(body({ startedAt: Date.now() - 2 * 86_400_000 }))).status, 400);
    touchedNothing();
  });

  it("answers with no-store and an x-request-id, and keeps a well-formed one the caller sent", async () => {
    const response = await post({}, { "x-request-id": "req-abcdefgh" });
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("x-request-id"), "req-abcdefgh");
    const generated = await post({}, { "x-request-id": "bad id!" });
    assert.match(generated.headers.get("x-request-id") ?? "", /^[0-9a-f-]{36}$/);
  });

  it("fails closed (502) when Cloudflare cannot be reached, before any database work", async () => {
    const response = await post(body());
    assert.equal(response.status, 502);
    assert.equal(await codeOf(response), "UPSTREAM");
    assert.equal(fake.queries.length, 0);
  });
});

describe("CSP and user agent", () => {
  it("allows Turnstile's script and frame, and nothing else new", () => {
    const csp = buildCsp({
      isDev: false,
      scriptSrc: ["https://challenges.cloudflare.com"],
      frameSrc: ["https://challenges.cloudflare.com"],
    });
    assert.match(csp, /script-src 'self' https:\/\/challenges\.cloudflare\.com(;|$)/);
    assert.match(csp, /frame-src https:\/\/challenges\.cloudflare\.com(;|$)/);
    assert.match(csp, /connect-src 'self'(;|$)/);
    assert.match(buildCsp({ isDev: false }), /frame-src 'none'/);
  });

  it("reduces a User-Agent to a family", () => {
    assert.equal(userAgentFamily(null), null);
    assert.equal(userAgentFamily("Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0"), "Firefox");
    assert.equal(userAgentFamily("Mozilla/5.0 AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0"), "Edge");
    assert.equal(userAgentFamily("Mozilla/5.0 AppleWebKit/537.36 Chrome/120.0 Safari/537.36"), "Chrome");
    assert.equal(userAgentFamily("Mozilla/5.0 (Macintosh) AppleWebKit/605 Version/17 Safari/605"), "Safari");
    assert.equal(userAgentFamily("curl/8.0"), "Bot");
  });
});
