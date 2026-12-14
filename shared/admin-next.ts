/**
 * Where to send an admin after sign-in. Only a path inside /admin is accepted: anything else (another site,
 * a protocol-relative URL, a backslash trick, a path outside /admin) becomes /admin. No `server-only`: the sign-in
 * form checks it again in the browser before navigating.
 */
export function safeAdminNext(value: string | string[] | null | undefined): string {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (typeof candidate !== "string" || candidate.length === 0 || candidate.length > 512) return "/admin";
  if (!/^\/admin(?:[/?#]|$)/.test(candidate)) return "/admin";
  if (candidate.includes("\\") || /[\u0000-\u001f\u007f]/.test(candidate) || candidate.includes("//")) return "/admin";
  // The sign-in pages themselves would loop.
  if (/^\/admin\/(?:login|security\/setup)(?:[/?#]|$)/.test(candidate)) return "/admin";
  return candidate;
}
