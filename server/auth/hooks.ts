import "server-only";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { insertAudit } from "@/server/db/queries/audit";
import { withTx } from "@/server/db/tx";
import { FRESH_SESSION_PATHS, SECURITY_EVENTS, isFresh } from "@/server/auth/policy";
import { logger } from "@/server/log/logger";

/**
 * Hooks on every Better Auth endpoint, whether it is called over HTTP (the browser) or from this app's code:
 *  - before: the endpoints in FRESH_SESSION_PATHS refuse a session older than the fresh window;
 *  - after: each security event in SECURITY_EVENTS is written to the audit trail, with the user id as actor and no
 *    other personal data (ids and the event name only).
 * An audit failure is logged by name and never breaks the sign-in or the change that was just made.
 */

export const requireFreshForSensitivePaths = createAuthMiddleware(async (ctx) => {
  if (!FRESH_SESSION_PATHS.includes(ctx.path)) return;
  // Called from code with no request and no headers (the bootstrap script): there is no session to be fresh.
  if (!ctx.request && !ctx.headers) return;
  const session = await getSessionFromCtx(ctx);
  if (!session) return; // the endpoint itself answers 401
  if (!isFresh(session.session.createdAt)) {
    throw new APIError("FORBIDDEN", { message: "Sign in again to continue.", code: "SESSION_NOT_FRESH" });
  }
});

/** Writes one security audit row for `userId`. Never throws. */
export async function recordSecurityEvent(input: {
  userId: string;
  action: string;
  targetType?: string;
  targetId?: string;
  requestId?: string;
}): Promise<void> {
  try {
    await withTx({ role: "app_admin", userId: input.userId, ...(input.requestId ? { requestId: input.requestId } : {}) }, (tx) =>
      insertAudit(tx, {
        actorType: "admin",
        actorId: input.userId,
        action: input.action,
        targetType: input.targetType ?? "user",
        targetId: input.targetId ?? input.userId,
        metadata: {},
      }),
    );
  } catch (error) {
    logger.warn({ action: input.action, errorName: error instanceof Error ? error.name : "error" }, "auth_audit: could not record");
  }
}

export const auditSecurityEvents = createAuthMiddleware(async (ctx) => {
  const action = SECURITY_EVENTS[ctx.path];
  if (!action) return;
  const returned: unknown = ctx.context.returned;
  if (isAPIError(returned)) return;
  const actor = ctx.context.session?.user.id ?? ctx.context.newSession?.user.id;
  if (!actor) return; // no signed-in actor: the bootstrap script's createUser, for example
  const created = (returned as { user?: { id?: unknown } } | null)?.user?.id;
  await recordSecurityEvent({
    userId: actor,
    action,
    ...(typeof created === "string" && ctx.path === "/admin/create-user" ? { targetId: created } : {}),
  });
});

/** The first successful code check turns two-factor on: that is the one user update the verify endpoint makes. */
export async function auditTwoFactorEnabled(user: { id: string; twoFactorEnabled?: unknown }, context: { path?: string } | null): Promise<void> {
  if (context?.path === "/two-factor/verify-totp" && user.twoFactorEnabled === true) {
    await recordSecurityEvent({ userId: user.id, action: "security.2fa_enabled" });
  }
}
