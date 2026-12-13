import "server-only";
import pino from "pino";
import { env } from "@/env";

/**
 * The one server-side logger: JSON lines on stdout, no transport (a log
 * shipper or the host's log drain does the rest; pino-pretty is not a
 * dependency and must not be added to production).
 *
 * Redaction is by key name, as defense in depth for a field someone logs by
 * accident. It is not a license to log request content: log ids, codes, counts
 * and durations, never bodies. Each key is covered at the top level and one and
 * two levels down (`email`, `*.email`, `*.*.email`), because pino's `*` matches
 * exactly one segment, so `*.email` alone misses `{ email }` and `{ a: { b: { email } } }`.
 *
 * Side effect to know about: `message` is redacted, so a serialised error
 * (`{ err }`) loses `err.message`. Log `{ errorName, code }` instead.
 */
const SENSITIVE_KEYS = [
  "email",
  "name",
  "phone",
  "message",
  "password",
  "token",
  "secret",
  "authorization",
  "cookie",
  "ip",
  "turnstileToken",
] as const;

const PREFIXES = ["", "*.", "*.*."] as const;

export const REDACT_PATHS: readonly string[] = [
  ...PREFIXES.flatMap((prefix) => SENSITIVE_KEYS.map((key) => `${prefix}${key}`)),
  "req.headers.cookie",
  "req.headers.authorization",
];

/**
 * Lines go out through process.stdout.write rather than pino's own file-descriptor writer: the same JSON lines on the
 * same stream. `logSink` is exported as the seam for tests that must prove a secret never reaches a log line (spy on
 * `logSink.write`; spying on process.stdout would also catch the test runner's own output).
 */
export const logSink = {
  write(line: string): void {
    process.stdout.write(line);
  },
};

export const logger = pino(
  {
    level: env.LOG_LEVEL,
    base: { service: "savriol" },
    redact: { paths: [...REDACT_PATHS], censor: "[redacted]" },
    timestamp: pino.stdTimeFunctions.isoTime,
  },
  logSink,
);

export type Logger = typeof logger;

/** A logger that stamps `requestId` on every line. Without an id it returns the root logger. */
export function child(requestId: string | null | undefined): Logger {
  return requestId ? logger.child({ requestId }) : logger;
}

/** The request's logger, keyed by the `x-request-id` that proxy.ts guarantees on /api and pages. */
export function requestLog(request: Request): Logger {
  return child(request.headers.get("x-request-id"));
}
