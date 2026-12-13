import { NextResponse, type NextRequest } from "next/server";
import { child } from "@/lib/log/logger";
import { clientKey } from "@/lib/security/client-key";
import { isOriginExempt } from "@/lib/security/origin";
import { isSelfLimited, limit, limiterFor } from "@/lib/security/rate-limit";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** A request id we accept from a caller: 16 to 64 of [A-Za-z0-9-]. Anything else could forge or split a log line. */
const REQUEST_ID = /^[A-Za-z0-9-]{16,64}$/;

// Misconfiguration must be visible without flooding logs: warn once per process.
let warnedKeyUnavailable = false;

type Forward = () => NextResponse;

/**
 * Every matched request (pages and /api, not static assets) leaves with an
 * `x-request-id` response header, and the route handler receives the same id
 * as a request header (`requestLog(request)` in lib/log/logger.ts reads it).
 * A valid id from the caller is kept; otherwise a new UUID is made.
 *
 * Everything below that applies to /api/* only: for non-safe requests (except
 * /api/webhooks, /api/cron, /api/auth), `Sec-Fetch-Site: cross-site` is refused
 * with 403, the response is marked `Vary: Origin, Sec-Fetch-Site`, and requests
 * are rate limited. Rate limiting fails open: if limiting is not configured or
 * Redis is slow or down, the request passes without RateLimit-* headers. Pages
 * get no limiting here (Server Actions have their own Origin check). Node runtime
 * only (Proxy has no edge runtime), so there is no `runtime` export.
 */
export async function proxy(request: NextRequest) {
  const incoming = request.headers.get("x-request-id");
  const requestId = incoming && REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID();

  const headers = new Headers(request.headers);
  headers.set("x-request-id", requestId);
  const forward: Forward = () => NextResponse.next({ request: { headers } });

  const { pathname } = request.nextUrl;
  const isApi = pathname === "/api" || pathname.startsWith("/api/");
  const response = isApi ? await guardApi(request, forward, requestId) : forward();

  response.headers.set("x-request-id", requestId);
  return response;
}

async function guardApi(request: NextRequest, forward: Forward, requestId: string) {
  if (SAFE_METHODS.has(request.method) || isOriginExempt(request.nextUrl.pathname)) {
    return limited(request, forward, requestId);
  }

  // Early, cheap refusal of browser-declared cross-site mutations. Route handlers
  // still run the strict Origin check; this only saves them (and Redis) the work.
  let response: NextResponse;
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    child(requestId).warn({ event: "cross_site_refused", path: request.nextUrl.pathname }, "cross-site mutation refused");
    response = NextResponse.json({ error: "forbidden_origin" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  } else {
    response = await limited(request, forward, requestId);
  }

  // The verdict depends on these headers, so shared caches must key on them.
  response.headers.append("Vary", "Origin, Sec-Fetch-Site");
  return response;
}

async function limited(request: NextRequest, forward: Forward, requestId: string) {
  const { pathname } = request.nextUrl;
  if (SAFE_METHODS.has(request.method) || isSelfLimited(pathname)) return forward();

  const limiter = limiterFor(pathname);
  let result;
  try {
    const key = await clientKey(request);
    result = await limit(limiter, key);
  } catch {
    if (!warnedKeyUnavailable) {
      warnedKeyUnavailable = true;
      child(requestId).warn({ component: "rate_limit" }, "client key unavailable; failing open");
    }
    return forward();
  }
  if (!result.enforced) return forward();

  // RateLimit-Reset is delta-seconds, like Retry-After.
  const resetSeconds = Math.max(0, Math.ceil((result.reset - Date.now()) / 1000));
  const rateLimitHeaders = {
    "RateLimit-Limit": String(result.limit),
    "RateLimit-Remaining": String(result.remaining),
    "RateLimit-Reset": String(resetSeconds),
  };

  if (!result.success) {
    child(requestId).warn({ event: "rate_limited", limiter, path: pathname, retryAfter: Math.max(1, resetSeconds) }, "rate limited");
    return NextResponse.json(
      { error: "rate_limited" },
      {
        status: 429,
        headers: { ...rateLimitHeaders, "Retry-After": String(Math.max(1, resetSeconds)), "Cache-Control": "no-store" },
      },
    );
  }

  const response = forward();
  for (const [name, value] of Object.entries(rateLimitHeaders)) response.headers.set(name, value);
  return response;
}

export const config = {
  // Pages and /api; not build assets or any path with a file extension (icons, fonts, robots.txt, images).
  matcher: ["/((?!_next/static|_next/image|.*\\..*).*)"],
};
