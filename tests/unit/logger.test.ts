import { Writable } from "node:stream";
import pino from "pino";
import { describe, expect, it } from "vitest";
import { child, logger, REDACT_PATHS, requestLog } from "@/server/log/logger";

// Builds a pino instance from the logger's own REDACT_PATHS (the module's destination is stdout, which a test
// cannot capture). The redaction rules under test are the production ones.
function capture() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _enc, done) {
      lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
      done();
    },
  });
  const log = pino({ redact: { paths: [...REDACT_PATHS], censor: "[redacted]" } }, stream);
  return { log, lines };
}

const EMAIL = "ada@example.com";
const TOKEN = "tok_live_abcdef123456";
const COOKIE = "session=abc.def.ghi";

describe("logger redaction", () => {
  it("redacts email, token and cookie values at the top level", () => {
    const { log, lines } = capture();
    log.info({ email: EMAIL, token: TOKEN, cookie: COOKIE, turnstileToken: TOKEN, requestId: "r1" }, "x");
    expect(lines[0]).toMatchObject({
      email: "[redacted]",
      token: "[redacted]",
      cookie: "[redacted]",
      turnstileToken: "[redacted]",
      requestId: "r1",
    });
  });

  it("redacts one and two levels down", () => {
    const { log, lines } = capture();
    log.info({ inquiry: { email: EMAIL }, a: { b: { token: TOKEN, cookie: COOKIE } } }, "x");
    expect(lines[0]).toMatchObject({
      inquiry: { email: "[redacted]" },
      a: { b: { token: "[redacted]", cookie: "[redacted]" } },
    });
  });

  it("redacts request headers (cookie, authorization)", () => {
    const { log, lines } = capture();
    log.info({ req: { headers: { cookie: COOKIE, authorization: `Bearer ${TOKEN}`, "user-agent": "ua" } } }, "x");
    expect(lines[0]).toMatchObject({
      req: { headers: { cookie: "[redacted]", authorization: "[redacted]", "user-agent": "ua" } },
    });
  });

  it("leaves none of the sensitive values anywhere in the serialised line", () => {
    const { log, lines } = capture();
    log.info(
      { email: EMAIL, deep: { x: { token: TOKEN } }, req: { headers: { cookie: COOKIE } }, message: "free text", ip: "1.2.3.4" },
      "x",
    );
    const text = JSON.stringify(lines[0]);
    for (const secret of [EMAIL, TOKEN, COOKIE, "free text", "1.2.3.4"]) expect(text).not.toContain(secret);
  });

  it("keeps non-sensitive fields", () => {
    const { log, lines } = capture();
    log.info({ code: "SPAM", durationMs: 12, count: 3 }, "x");
    expect(lines[0]).toMatchObject({ code: "SPAM", durationMs: 12, count: 3 });
  });

  it("covers every sensitive key at each of the three depths", () => {
    for (const key of ["email", "name", "phone", "message", "password", "token", "secret", "authorization", "cookie", "ip", "turnstileToken"]) {
      for (const prefix of ["", "*.", "*.*."]) expect(REDACT_PATHS).toContain(`${prefix}${key}`);
    }
  });
});

describe("logger helpers", () => {
  it("child() returns the root logger without an id and a bound child with one", () => {
    expect(child(null)).toBe(logger);
    expect(child("")).toBe(logger);
    expect(child("req-1").bindings()).toMatchObject({ requestId: "req-1" });
  });

  it("requestLog() reads x-request-id", () => {
    const log = requestLog(new Request("http://localhost/api", { headers: { "x-request-id": "abc" } }));
    expect(log.bindings()).toMatchObject({ requestId: "abc" });
  });

  it("is configured with the service name", () => {
    expect(logger.bindings()).toMatchObject({ service: "savriol" });
  });
});
