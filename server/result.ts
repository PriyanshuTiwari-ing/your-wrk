import { ERROR_STATUS, toPublicError, type ErrorCode, type ErrorDetails } from "@/server/errors";

/** What a Server Action returns instead of throwing. */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; details?: ErrorDetails } };

/** Cache-Control and X-Content-Type-Options always win over anything in `init.headers`. */
const FIXED_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } as const;

/**
 * A JSON error response whose body is exactly toPublicError(error): a code, a safe message and
 * optional field details, never more. The status comes from the error code (anything that is not
 * an AppError is a 500); `init` can add headers such as Retry-After but cannot change the status.
 */
export function jsonError(error: unknown, init: ResponseInit = {}): Response {
  const publicError = toPublicError(error);
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(FIXED_HEADERS)) headers.set(name, value);

  return Response.json(publicError, { status: ERROR_STATUS[publicError.code], headers });
}
