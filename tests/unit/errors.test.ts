import { describe, expect, it } from "vitest";
import { AppError, ERROR_STATUS, INTERNAL_MESSAGE, toPublicError, type ErrorCode } from "@/server/errors";

const EXPECTED: Record<ErrorCode, number> = {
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

describe("status map", () => {
  it("has exactly the expected codes and statuses", () => {
    expect({ ...ERROR_STATUS }).toEqual(EXPECTED);
    expect({ ...AppError.statusByCode }).toEqual(EXPECTED);
  });

  it.each(Object.entries(EXPECTED) as [ErrorCode, number][])("AppError(%s).status is %i", (code, status) => {
    expect(new AppError(code).status).toBe(status);
  });
});

describe("toPublicError", () => {
  const leaks = [
    new Error('relation "users" does not exist at 10.0.0.5:5432 password=hunter2'),
    new TypeError("Cannot read properties of undefined (reading 'secret')"),
    "postgres://user:pw@host/db",
    { message: "sk_live_123", stack: "at /srv/app.js:1" },
    null,
    undefined,
    42,
  ];

  it.each(leaks)("never returns the original message of a non-AppError (%#)", (thrown) => {
    const result = toPublicError(thrown);
    expect(result).toEqual({ code: "INTERNAL", message: INTERNAL_MESSAGE });
    const text = JSON.stringify(result);
    for (const needle of ["hunter2", "10.0.0.5", "secret", "postgres://", "sk_live", "/srv/app.js"]) {
      expect(text).not.toContain(needle);
    }
  });

  it("exposes only code, publicMessage and details of an AppError", () => {
    const error = new AppError("VALIDATION", {
      publicMessage: "Check the email.",
      details: { email: "Enter a valid email address." },
      cause: new Error("internal: select * from inquiries"),
      retryAfter: "2",
    });
    expect(toPublicError(error)).toEqual({
      code: "VALIDATION",
      message: "Check the email.",
      details: { email: "Enter a valid email address." },
    });
  });

  it("uses a generic written-for-visitors message when none is given, and omits empty details", () => {
    const result = toPublicError(new AppError("RATE_LIMITED"));
    expect(result).toEqual({ code: "RATE_LIMITED", message: "Too many requests. Try again in a few minutes." });
    expect("details" in result).toBe(false);
  });

  it("keeps the cause and retryAfter on the error for logs and headers only", () => {
    const cause = new Error("db down");
    const error = new AppError("UPSTREAM", { cause, retryAfter: "5" });
    expect(error.cause).toBe(cause);
    expect(error.retryAfter).toBe("5");
  });
});
