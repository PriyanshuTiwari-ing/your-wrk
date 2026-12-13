/** A request id we accept or emit: 16 to 64 of [A-Za-z0-9-]. Anything else could forge or split a log line. */
export const REQUEST_ID = /^[A-Za-z0-9-]{16,64}$/;

export const isRequestId = (value: unknown): value is string => typeof value === "string" && REQUEST_ID.test(value);
