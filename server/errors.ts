/**
 * The error model for the backend. Services throw AppError; route handlers and Server Actions turn
 * anything they catch into a public shape with toPublicError(), so nothing but a code and a
 * deliberately written message ever reaches a client.
 *
 * No `server-only` import: this file holds no secrets, and client code may import its types.
 */

export type ErrorCode =
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "SPAM"
  | "IDEMPOTENCY_MISMATCH"
  | "UPSTREAM"
  | "INTERNAL";

/** Field name to message, for example { email: "Enter a valid email address." }. Safe to show. */
export type ErrorDetails = Record<string, string>;

/** HTTP status for each code. */
export const ERROR_STATUS: Readonly<Record<ErrorCode, number>> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  SPAM: 422,
  IDEMPOTENCY_MISMATCH: 409,
  UPSTREAM: 502,
  INTERNAL: 500,
};

/** Used when a thrown AppError does not supply its own message. Written for visitors, never for logs. */
const DEFAULT_MESSAGE: Readonly<Record<ErrorCode, string>> = {
  VALIDATION: "Some fields need attention.",
  UNAUTHORIZED: "Sign in to continue.",
  FORBIDDEN: "You don't have access to this.",
  NOT_FOUND: "We couldn't find that.",
  CONFLICT: "That conflicts with the current state. Refresh and try again.",
  RATE_LIMITED: "Too many requests. Try again in a few minutes.",
  SPAM: "We couldn't accept that submission.",
  IDEMPOTENCY_MISMATCH: "That request key was already used for a different request.",
  UPSTREAM: "A service we depend on is unavailable. Try again shortly.",
  INTERNAL: "Something went wrong.",
};

export const INTERNAL_MESSAGE = DEFAULT_MESSAGE.INTERNAL;

export type PublicError = { code: ErrorCode; message: string; details?: ErrorDetails };

export type AppErrorOptions = {
  /** Safe to show to a visitor. Defaults to a generic message for the code. */
  publicMessage?: string;
  details?: ErrorDetails;
  /** The underlying error, kept for logs. Never sent to a client. */
  cause?: unknown;
  /** Seconds to wait before retrying, as the route's Retry-After header value (for example "2"). Not part of the public body. */
  retryAfter?: string;
};

export class AppError extends Error {
  /** Code to HTTP status, also available as `AppError.statusByCode`. */
  static readonly statusByCode = ERROR_STATUS;

  readonly code: ErrorCode;
  readonly status: number;
  /** The only message that may reach a client. `message` is for logs and may be more specific. */
  readonly publicMessage: string;
  readonly details?: ErrorDetails;
  /** Value for a Retry-After response header, when the caller should wait and retry. */
  readonly retryAfter?: string;

  constructor(code: ErrorCode, options: AppErrorOptions = {}) {
    const publicMessage = options.publicMessage ?? DEFAULT_MESSAGE[code];
    super(publicMessage, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.publicMessage = publicMessage;
    if (options.details) this.details = options.details;
    if (options.retryAfter) this.retryAfter = options.retryAfter;
  }
}

/**
 * The only shape an error may take on its way out. An AppError exposes its public fields;
 * anything else (a driver error, a TypeError, a thrown string) becomes a generic INTERNAL error,
 * so SQL, hostnames, stack traces and secrets cannot leak through here.
 */
export function toPublicError(error: unknown): PublicError {
  if (error instanceof AppError) {
    return error.details
      ? { code: error.code, message: error.publicMessage, details: error.details }
      : { code: error.code, message: error.publicMessage };
  }
  return { code: "INTERNAL", message: INTERNAL_MESSAGE };
}
