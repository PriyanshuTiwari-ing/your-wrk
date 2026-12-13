import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { clientKey } from "@/lib/security/client-key";
import { limit, limiterFor } from "@/lib/security/rate-limit";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Admin paths a visitor without a session may still open: the sign-in page and two-factor enrolment. */
const PUBLIC_ADMIN_PATHS = ["/admin/login", "/admin/security/setup"];
const COOKIE_PREFIX = "savriol";

const isHealthPath = (pathname: string) => pathname === "/api/health" || pathname.startsWith("/api/health/");
const isAdminPath = (pathname: string) => pathname === "/admin" || pathname.startsWith("/admin/");
const isPublicAdminPath = (pathname: string) =>
  PUBLIC_ADMIN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

// Misconfiguration must be visible without flooding logs: warn once per process.
let warnedKeyUnavailable = false;

/**
 * Three light jobs, none of which touches the database:
 *  1. Rejects any request that carries `x-middleware-subrequest`. Only Next sets it, on its own internal calls; a
 *     client sending it was trying to skip proxy and middleware (CVE-2025-29927). Patched in Next 16, kept as defence in depth.
 *  2. Sends a visitor with no session cookie from /admin/** to /admin/login. This is a convenience, not security: it
 *     checks that a cookie exists, not that it is valid. Every admin page, action and route re-checks with
 *     requireAdmin() (server/security/auth-guard.ts).
 *  3. Rate limits every non-safe request to /api/*. Fails open: if limiting is not configured or Redis is slow or
 *     down, the request passes without RateLimit-* headers.
 * Node runtime only (Proxy has no edge runtime), so there is no `runtime` export.
 */
export async function proxy(request: NextRequest) {
  if (request.headers.has("x-middleware-subrequest")) {
    return new NextResponse(null, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const { pathname, search } = request.nextUrl;
  // Health probes are for monitors: no session redirect and no rate limit, so an alert cannot be throttled away.
  if (isHealthPath(pathname)) return NextResponse.next();

  if (isAdminPath(pathname) && !isPublicAdminPath(pathname) && !getSessionCookie(request, { cookiePrefix: COOKIE_PREFIX })) {
    const login = new URL("/admin/login", request.url);
    login.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(login);
  }

  // The matcher now covers pages as well, but only the API is rate limited.
  if (!pathname.startsWith("/api/")) return NextResponse.next();
  if (SAFE_METHODS.has(request.method)) return NextResponse.next();

  let result;
  try {
    const key = await clientKey(request);
    result = await limit(limiterFor(request.nextUrl.pathname), key);
  } catch (error) {
    if (!warnedKeyUnavailable) {
      warnedKeyUnavailable = true;
      console.warn("rate_limit: client key unavailable; failing open", (error as Error).message);
    }
    return NextResponse.next();
  }
  if (!result.enforced) return NextResponse.next();

  // RateLimit-Reset is delta-seconds, like Retry-After.
  const resetSeconds = Math.max(0, Math.ceil((result.reset - Date.now()) / 1000));
  const rateLimitHeaders = {
    "RateLimit-Limit": String(result.limit),
    "RateLimit-Remaining": String(result.remaining),
    "RateLimit-Reset": String(resetSeconds),
  };

  if (!result.success) {
    return NextResponse.json(
      { error: "rate_limited" },
      {
        status: 429,
        headers: { ...rateLimitHeaders, "Retry-After": String(Math.max(1, resetSeconds)), "Cache-Control": "no-store" },
      },
    );
  }

  const response = NextResponse.next();
  for (const [name, value] of Object.entries(rateLimitHeaders)) response.headers.set(name, value);
  return response;
}

export const config = {
  // Every page and API route, except Next's static files and anything with a file extension (images, fonts, robots.txt).
  matcher: ["/((?!_next/static|_next/image|.*\\..*).*)"],
};
