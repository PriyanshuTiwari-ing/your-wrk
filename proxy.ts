import { NextResponse, type NextRequest } from "next/server";
import { clientKey } from "@/lib/security/client-key";
import { isOriginExempt } from "@/lib/security/origin";
import { isSelfLimited, limit, limiterFor } from "@/lib/security/rate-limit";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// Misconfiguration must be visible without flooding logs: warn once per process.
let warnedKeyUnavailable = false;

/**
 * For non-safe requests to /api/* (except /api/webhooks, /api/cron, /api/auth):
 * refuses `Sec-Fetch-Site: cross-site` with 403, and marks the response
 * `Vary: Origin, Sec-Fetch-Site`. Then rate limits every non-safe request. Rate limiting fails open: if limiting is not
 * configured or Redis is slow or down, the request passes without RateLimit-*
 * headers. Node runtime only (Proxy has no edge runtime), so there is no
 * `runtime` export.
 */
export async function proxy(request: NextRequest) {
  if (SAFE_METHODS.has(request.method) || isOriginExempt(request.nextUrl.pathname)) return limited(request);

  // Early, cheap refusal of browser-declared cross-site mutations. Route handlers
  // still run the strict Origin check; this only saves them (and Redis) the work.
  const response =
    request.headers.get("sec-fetch-site") === "cross-site"
      ? NextResponse.json({ error: "forbidden_origin" }, { status: 403, headers: { "Cache-Control": "no-store" } })
      : await limited(request);

  // The verdict depends on these headers, so shared caches must key on them.
  response.headers.append("Vary", "Origin, Sec-Fetch-Site");
  return response;
}

async function limited(request: NextRequest) {
  if (SAFE_METHODS.has(request.method) || isSelfLimited(request.nextUrl.pathname)) return NextResponse.next();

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
  matcher: ["/api/:path*"],
};
