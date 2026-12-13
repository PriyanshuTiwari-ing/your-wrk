/**
 * Response conventions shared by every route under app/api. Nothing here is
 * server-only on purpose: it is plain Response construction.
 *
 *  - Every API response is `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
 *    (The site-wide headers already add nosniff; repeating it here keeps a route correct on its own.)
 *  - Failures go through `jsonError` (lib/errors.ts): a code, never a message, stack or request content.
 *  - A route exports only the methods it implements, plus `unsupportedMethods(...)` for the rest, because
 *    Next's own 405 has no `Allow` header (RFC 9110 requires one) and its automatic OPTIONS answer would
 *    list whatever is exported.
 */

export const API_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

/** Largest JSON body a public (unauthenticated) route accepts. */
export const PUBLIC_JSON_MAX_BYTES = 16 * 1024;
/** Largest JSON body an authenticated admin content route accepts. */
export const ADMIN_JSON_MAX_BYTES = 256 * 1024;

export function apiJson(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  for (const [name, value] of Object.entries(API_HEADERS)) headers.set(name, value);
  return Response.json(body, { status, headers });
}

export function apiNoContent(status = 204, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  for (const [name, value] of Object.entries(API_HEADERS)) headers.set(name, value);
  return new Response(null, { status, headers });
}

/**
 * Handlers for every method the route does NOT implement, to be exported next to the real ones:
 *
 *   export const { GET, PUT, PATCH, DELETE, HEAD, OPTIONS } = unsupportedMethods(["POST"]);
 *
 * Unsupported methods answer 405 with `Allow`; OPTIONS answers 204 with `Allow`.
 * Do not list a method here that the route implements: export that one yourself.
 */
export function unsupportedMethods(implemented: readonly ("GET" | "POST" | "PUT" | "PATCH" | "DELETE")[]) {
  const allowHeader = [...implemented, ...(implemented.includes("GET") ? ["HEAD"] : []), "OPTIONS"].join(", ");
  const reject = () => apiJson({ error: "method_not_allowed" }, 405, { Allow: allowHeader });
  return {
    GET: reject,
    PUT: reject,
    PATCH: reject,
    DELETE: reject,
    HEAD: reject,
    OPTIONS: () => apiNoContent(204, { Allow: allowHeader }),
  };
}
