import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * `Authorization: Bearer <secret>` check for machine callers (Vercel Cron, uptime monitors).
 * Compares through a fixed-length digest, so neither the length nor the content of the secret leaks by timing.
 */
export function bearerMatches(header: string | null, secret: string): boolean {
  const supplied = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  const a = createHash("sha256").update(supplied).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}
