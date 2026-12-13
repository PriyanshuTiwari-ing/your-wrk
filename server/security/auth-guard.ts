import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { auth } from "@/server/auth/auth";
import { withTx, type Tx } from "@/server/db/tx";
import { checkAdmin, type AdminIdentity } from "@/server/security/auth-guard-check";

export { checkAdmin, type AdminIdentity };

/**
 * Server-side authorization for everything under /admin and /api/admin. The proxy only redirects visitors who
 * have no session cookie, and it is not a security boundary: every admin page, Server Action and Route Handler
 * calls `requireAdmin()` (or `adminTx`) itself, and nothing else decides who is an admin.
 */

/**
 * The current session, once per request. The cookie cache is bypassed on purpose: with it, a role change, a ban
 * or a revoked session would stay in effect for up to five minutes, which is too long for admin authorization.
 */
export const getSession = cache(async () =>
  auth.api.getSession({ headers: await headers(), query: { disableCookieCache: true } }),
);

/**
 * Returns the signed-in admin, or throws UNAUTHORIZED (no session) or FORBIDDEN (not an admin, banned, or no
 * two-factor yet). `mfa: false` is for the two-factor setup page alone, where an admin has to be able to enrol.
 */
export async function requireAdmin({ mfa = true }: { mfa?: boolean } = {}): Promise<AdminIdentity> {
  return checkAdmin(await getSession(), { mfa });
}

const REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/** Runs `fn` in a transaction as app_admin, after checking the admin. The audit trail gets the user and request ids. */
export async function adminTx<T>(fn: (tx: Tx, admin: AdminIdentity) => Promise<T>): Promise<T> {
  const admin = await requireAdmin();
  const supplied = (await headers()).get("x-request-id");
  const requestId = supplied && REQUEST_ID.test(supplied) ? supplied : crypto.randomUUID();
  return withTx({ role: "app_admin", userId: admin.userId, requestId }, (tx) => fn(tx, admin));
}
