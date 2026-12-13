# Admin authentication: policy

The code is in `server/auth/` (configuration, `policy.ts`, hooks) and `server/security/auth-guard*.ts` (the checks every admin page, action and route calls).

## Always

- **Two-factor is mandatory.** `requireAdmin()` defaults to `mfa: true`: an admin without two-factor is redirected to `/admin/security/setup`, the one place that calls it with `mfa: false`. A unit test fails if `mfa: false` appears anywhere else.
- **Sessions are checked on every request**, without the five-minute cookie cache, so a revoked session, a ban or a role change takes effect on the next request. Sessions are stored in Redis and in the database.

## Fresh session

A session is fresh for 10 minutes after sign-in (`FRESH_AGE_SECONDS` in `server/auth/policy.ts`, also Better Auth's `session.freshAge`). These need one:

| Action | Where it is enforced |
|---|---|
| Change password, turn two-factor off, add or empower another admin | Better Auth `before` hook on `/change-password`, `/two-factor/disable`, `/admin/create-user`, `/admin/set-role`, `/admin/set-user-password`, `/admin/remove-user`: any caller, browser or code, gets 403 `SESSION_NOT_FRESH` |
| The same, from the security page | `requireFreshSession()` in the Server Action, which answers with `details.reauth` |
| Delete a case study, delete a media file | `freshAdminTx` in `server/services/admin-case-studies.ts` and `server/services/media.ts` |

A stale session is answered with `details.reauth = "1"`; the browser sends the admin to `/admin/login?reauth=1&next=<the page>`, and after signing in again they land back on it. There is no button to turn two-factor off: with it mandatory, an admin who did would lock themselves out, and the endpoint is protected for anyone who calls it directly.

To try it locally, set `FRESH_AGE_SECONDS` to 60 and wait.

## Audit trail of security events

`server/auth/hooks.ts` writes one `audit_logs` row (actor `admin`, the user id as actor and target, no other data) for each of: `security.2fa_enabled`, `security.2fa_disabled`, `security.password_changed`, `security.backup_codes_regenerated`, `security.session_revoked`, `security.sessions_revoked_all`, `security.sessions_revoked_others`, `security.passkey_added`, `security.passkey_removed`, `security.admin_user_created`, `security.admin_role_changed`, `security.admin_user_removed`, `security.admin_password_set`. The hooks run for every Better Auth call, over HTTP or from code, so the event is recorded however it was triggered; a call made with no signed-in actor (the bootstrap script) is not. An audit failure is logged by name and never breaks the change.

## /admin/security

Active sessions (device, address, times; the token never leaves the server) with Revoke and Sign out, Sign out everywhere, change password (signs out the other sessions), regenerate backup codes (shown once), add another admin.
