import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * Source-level guards for server/services/inquiries.ts. The behaviour (one transaction, replay, mismatch,
 * no personal data in the outbox, audit and idempotency rows) was verified by hand on a real Postgres 16
 * under row-level security; the success path cannot run on the recording fake, which returns no rows.
 */
const source = readFileSync("server/services/inquiries.ts", "utf8");
const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("inquiries service", () => {
  it("makes no network call and imports no email or Turnstile code", () => {
    assert.doesNotMatch(code, /\bfetch\(|send[A-Z]\w*\(|turnstile|resend|email\/send/i);
  });

  it("runs as app_anon in one withTx and never uses RETURNING", () => {
    assert.equal(code.match(/withTx\(/g)?.length, 1);
    assert.match(code, /role: "app_anon"/);
    assert.doesNotMatch(code, /returning/i);
  });

  it("keeps the outbox payload and audit metadata to ids and the source", () => {
    const payload = code.match(/payload: (\{[^}]*\})/)?.[1] ?? "";
    const metadata = code.match(/metadata: (\{[^}]*\})/)?.[1] ?? "";
    assert.equal(payload.replace(/\s/g, ""), "{inquiryId:id}");
    assert.equal(metadata.replace(/\s/g, ""), "{source:SOURCE}");
  });

  it("leaves the token and the bot-check fields out of the request hash", () => {
    const identity = code.slice(code.indexOf("function identity"), code.indexOf("export async function createInquiry"));
    assert.doesNotMatch(identity, /turnstileToken|startedAt|website/);
  });
});
