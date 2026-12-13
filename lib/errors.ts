import "server-only";

/**
 * Application errors for route handlers and Server Actions. `jsonError` turns
 * any thrown value into a response, so handlers have one catch path. Bodies
 * carry a code only: no messages, no request content, no validation details.
 * (`HttpError` in lib/security/request.ts is the older body-parsing error;
 * `jsonError` renders it the same way.)
 */

export type AppErrorCode = "RATE_LIMITED" | "UNAVAILABLE" | "VALIDATION" | "FORBIDDEN_ORIGIN" | "INTERNAL";

const STATUS: Record<AppErrorCode, number> = {
  RATE_LIMITED: 429,
  UNAVAILABLE: 503,
  VALIDATION: 400,
  FORBIDDEN_ORIGIN: 403,
  INTERNAL: 500,
};

/** What the limiter decided, so a 429 can carry the standard RateLimit-* headers. */
export type RateLimitInfo = {
  limit: number;
  remaining: number;
  /** Seconds until the window resets. */
  resetSeconds: number;
};

export type AppErrorOptions = {
  /** Seconds the client should wait before retrying. Sent as Retry-After. */
  retryAfter?: number;
  rateLimit?: RateLimitInfo;
};

export class AppError extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;
  readonly rateLimit: RateLimitInfo | undefined;

  constructor(
    readonly code: AppErrorCode,
    options: AppErrorOptions = {},
  ) {
    super(code);
    this.name = "AppError";
    this.status = STATUS[code];
    this.retryAfter = options.retryAfter;
    this.rateLimit = options.rateLimit;
  }
}

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } as const;

/** Maps a thrown value to a JSON response. Unknown errors become a bare 500. */
export function jsonError(error: unknown): Response {
  if (error instanceof AppError) {
    const headers = new Headers(NO_STORE);
    if (error.retryAfter !== undefined) headers.set("Retry-After", String(error.retryAfter));
    if (error.code === "RATE_LIMITED" && error.rateLimit) {
      headers.set("RateLimit-Limit", String(error.rateLimit.limit));
      headers.set("RateLimit-Remaining", String(error.rateLimit.remaining));
      headers.set("RateLimit-Reset", String(error.rateLimit.resetSeconds));
    }
    return Response.json({ error: error.code.toLowerCase() }, { status: error.status, headers });
  }

  // Duck-typed so this file does not import request.ts (which is client-safe by design).
  if (error instanceof Error && error.name === "HttpError") {
    const { status, code } = error as Error & { status: number; code: string };
    return Response.json({ error: code }, { status, headers: NO_STORE });
  }

  return Response.json({ error: "internal" }, { status: 500, headers: NO_STORE });
}
