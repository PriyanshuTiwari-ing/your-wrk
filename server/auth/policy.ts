/**
 * The rules of admin session hygiene, as plain data and functions. No imports, so the policy can be read and tested on
 * its own: server/auth/auth.ts builds the Better Auth configuration from it, and server/security/auth-guard.ts uses
 * the same freshness rule for the actions of this app.
 */

/** A session is "fresh" for this long after sign-in. Sensitive actions need a fresh session. */
export const FRESH_AGE_SECONDS = 60 * 10;

/** True when a session created at `createdAt` is still fresh. Better Auth's own rule: `now - createdAt < freshAge`. */
export function isFresh(createdAt: Date | string | number, now: number = Date.now(), freshAgeSeconds: number = FRESH_AGE_SECONDS): boolean {
  return now - new Date(createdAt).getTime() < freshAgeSeconds * 1000;
}

/**
 * Better Auth endpoints that need a fresh session even when called straight over HTTP: changing a password, turning
 * two-factor off, and everything that creates or empowers another admin. (Deleting a case study or a media file is
 * enforced in this app's own services, with the same `isFresh`.)
 */
export const FRESH_SESSION_PATHS: readonly string[] = [
  "/change-password",
  "/two-factor/disable",
  "/admin/create-user",
  "/admin/set-role",
  "/admin/set-user-password",
  "/admin/remove-user",
];

/** Better Auth paths that are security events, and the audit action each one records when it succeeds. */
export const SECURITY_EVENTS: Readonly<Record<string, string>> = {
  "/change-password": "security.password_changed",
  "/two-factor/disable": "security.2fa_disabled",
  "/two-factor/generate-backup-codes": "security.backup_codes_regenerated",
  "/revoke-session": "security.session_revoked",
  "/revoke-sessions": "security.sessions_revoked_all",
  "/revoke-other-sessions": "security.sessions_revoked_others",
  "/passkey/verify-registration": "security.passkey_added",
  "/passkey/delete-passkey": "security.passkey_removed",
  "/admin/create-user": "security.admin_user_created",
  "/admin/set-role": "security.admin_role_changed",
  "/admin/remove-user": "security.admin_user_removed",
  "/admin/set-user-password": "security.admin_password_set",
};
