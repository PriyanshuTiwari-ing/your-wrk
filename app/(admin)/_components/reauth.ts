/**
 * A sensitive action answered "sign in again" (the server's `details.reauth`). Send the admin to the sign-in page with
 * the page they were on as `next`, so they come back to it after confirming. `safeAdminNext` checks it again there.
 */
export const needsReauth = (error: { details?: Record<string, string> | undefined }): boolean => error.details?.["reauth"] === "1";

export function reauthUrl(): string {
  return `/admin/login?reauth=1&next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`;
}
