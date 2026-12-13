import "server-only";
import { env } from "@/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/log/logger";

/**
 * Origin and Fetch Metadata checks for state-changing Route Handlers.
 *
 *  - Origin present: it must equal the APP_URL origin (development also accepts
 *    http://localhost:3000). `Origin: null` never matches.
 *  - Origin missing: Sec-Fetch-Site must be same-origin or none.
 *  - Anything else: 403.
 *
 * Not the same as `assertSameOrigin` in request.ts, which compares Origin to
 * the Host header and serves the beacon routes. This one pins to a configured
 * origin, so a spoofed or rewritten Host cannot satisfy it.
 */

/** Verified by their own means: provider signatures, a cron secret, Better Auth's trustedOrigins. */
const EXEMPT_PREFIXES = ["/api/webhooks", "/api/cron", "/api/auth"];

export function isOriginExempt(pathname: string): boolean {
  return EXEMPT_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

const DEV_ORIGIN = "http://localhost:3000";

function allowedOrigins(): Set<string> {
  const origins = new Set<string>();
  if (env.APP_URL) origins.add(new URL(env.APP_URL).origin);
  if (env.NODE_ENV !== "production") origins.add(DEV_ORIGIN);
  return origins;
}

let warned = false;

/** Throws AppError FORBIDDEN_ORIGIN (403). Call it first in a mutating handler. */
export function assertSameOrigin(request: Request): void {
  if (isOriginExempt(new URL(request.url).pathname)) return;

  const allowed = allowedOrigins();
  if (allowed.size === 0 && !warned) {
    warned = true;
    logger.warn({ component: "origin" }, "APP_URL is not set; refusing every request that carries an Origin header");
  }

  const origin = request.headers.get("origin");
  if (origin !== null) {
    if (!allowed.has(origin)) throw new AppError("FORBIDDEN_ORIGIN");
    return;
  }

  // No Origin: a non-browser caller or an old browser. Only the browser's own word will do.
  const site = request.headers.get("sec-fetch-site");
  if (site !== "same-origin" && site !== "none") throw new AppError("FORBIDDEN_ORIGIN");
}
