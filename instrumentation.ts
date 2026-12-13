import type { Instrumentation } from "next";

/**
 * Next calls this for every server error that escapes a render, route handler,
 * Server Action or proxy. All it does is hand safe context to lib/log/report.ts,
 * which logs it and, if configured, forwards it to a vendor. The request's
 * headers (cookies included) and body are never passed on; only `x-request-id`
 * is read from them.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  // Node only: the logger and the vendor SDK are not available on the edge runtime.
  if (process.env["NEXT_RUNTIME"] !== "nodejs") return;

  const header = request.headers["x-request-id"];
  const { reportError } = await import("@/lib/log/report");
  await reportError(error, {
    digest: (error as { digest?: string } | null)?.digest,
    path: request.path,
    method: request.method,
    routeType: context.routeType,
    requestId: Array.isArray(header) ? header[0] : header,
  });
};
