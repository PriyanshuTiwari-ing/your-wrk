import "server-only";
import { AppError } from "@/server/errors";
import { assertSameOrigin, HttpError } from "@/server/security/request";

/**
 * CSRF guard for the admin's state-changing API routes: the Origin header must name this site. The session cookie
 * is SameSite=Lax, which already blocks most cross-site posts; this is the second layer. Throws FORBIDDEN.
 * Call it after `requireAdmin`, so a caller with no session still gets 401.
 */
export function assertAdminOrigin(request: Request): void {
  try {
    assertSameOrigin(request);
  } catch (error) {
    if (error instanceof HttpError) throw new AppError("FORBIDDEN");
    throw error;
  }
}
