"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { auth } from "@/server/auth/auth";
import { AppError, toPublicError } from "@/server/errors";
import type { ActionResult } from "@/server/result";
import { requireAdmin, requireFreshSession } from "@/server/security/auth-guard";
import { z } from "@/shared/zod";

/**
 * Session and credential management for the signed-in admin. Every action validates its input with Zod and checks the
 * admin itself; the ones that change credentials or add an admin also need a fresh session. The work is done by
 * Better Auth's server API with the visitor's own headers, so its checks apply too, and its hooks write the audit
 * entry for each security event (server/auth/hooks.ts).
 */

const Password = z.string().min(12).max(128);
const Email = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** Better Auth's errors, as the public shape: a stale session asks for sign-in again, a wrong password says so. */
function failure(error: unknown): { ok: false; error: ReturnType<typeof toPublicError> } {
  if (isAPIError(error)) {
    const code = (error.body as { code?: string } | undefined)?.code ?? "";
    if (code === "SESSION_NOT_FRESH") {
      return { ok: false, error: toPublicError(new AppError("UNAUTHORIZED", { publicMessage: "Sign in again to continue.", details: { reauth: "1" } })) };
    }
    if (code.includes("PASSWORD")) return { ok: false, error: toPublicError(new AppError("VALIDATION", { publicMessage: "That password isn't right.", details: { password: "That password isn't right." } })) };
    if (error.statusCode === 429) return { ok: false, error: toPublicError(new AppError("RATE_LIMITED")) };
    if (error.statusCode >= 400 && error.statusCode < 500) return { ok: false, error: toPublicError(new AppError("VALIDATION", { publicMessage: "That didn't work. Check the details and try again." })) };
  }
  return { ok: false, error: toPublicError(error) };
}

const invalid = (message: string) => ({ ok: false as const, error: toPublicError(new AppError("VALIDATION", { publicMessage: message })) });

export async function revokeSessionAction(input: unknown): Promise<ActionResult<{ signedOut: boolean }>> {
  try {
    await requireAdmin();
    const parsed = z.strictObject({ id: z.string().min(1).max(128) }).safeParse(input);
    if (!parsed.success) return invalid("That session can't be found.");
    const requestHeaders = await headers();
    const mine = await auth.api.listSessions({ headers: requestHeaders });
    const target = mine.find((session) => session.id === parsed.data.id);
    if (!target) return invalid("That session can't be found.");
    const current = await auth.api.getSession({ headers: requestHeaders });
    await auth.api.revokeSession({ headers: requestHeaders, body: { token: target.token } });
    return { ok: true, data: { signedOut: current?.session.id === target.id } };
  } catch (error) {
    return failure(error);
  }
}

/** Signs out every session of this admin, this one included. */
export async function signOutEverywhereAction(): Promise<ActionResult<{ signedOut: true }>> {
  try {
    await requireAdmin();
    await auth.api.revokeSessions({ headers: await headers() });
    return { ok: true, data: { signedOut: true } };
  } catch (error) {
    return failure(error);
  }
}

/** Changes the password and signs out every other session. */
export async function changePasswordAction(input: unknown): Promise<ActionResult<{ changed: true }>> {
  try {
    await requireFreshSession();
    const parsed = z.strictObject({ currentPassword: Password.or(z.string().min(1).max(128)), newPassword: Password }).safeParse(input);
    if (!parsed.success) return invalid("The new password must be 12 to 128 characters.");
    await auth.api.changePassword({ headers: await headers(), body: { ...parsed.data, revokeOtherSessions: true } });
    return { ok: true, data: { changed: true } };
  } catch (error) {
    return failure(error);
  }
}

/** Replaces the backup codes. The new ones are returned once and never stored in readable form. */
export async function regenerateBackupCodesAction(input: unknown): Promise<ActionResult<{ backupCodes: string[] }>> {
  try {
    await requireAdmin();
    const parsed = z.strictObject({ password: z.string().min(1).max(128) }).safeParse(input);
    if (!parsed.success) return invalid("Enter your password.");
    const result = await auth.api.generateBackupCodes({ headers: await headers(), body: { password: parsed.data.password } });
    return { ok: true, data: { backupCodes: result.backupCodes } };
  } catch (error) {
    return failure(error);
  }
}

/** Creates another admin. They set up two-factor the first time they sign in. Needs a fresh session. */
export async function addAdminAction(input: unknown): Promise<ActionResult<{ created: true }>> {
  try {
    await requireFreshSession();
    const parsed = z.strictObject({ email: Email, password: Password }).safeParse(input);
    if (!parsed.success) return invalid("Enter a valid email and a password of 12 to 128 characters.");
    await auth.api.createUser({
      headers: await headers(),
      body: { email: parsed.data.email, password: parsed.data.password, name: parsed.data.email.split("@")[0] ?? "Admin", role: "admin" },
    });
    return { ok: true, data: { created: true } };
  } catch (error) {
    return failure(error);
  }
}
