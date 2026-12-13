import { z } from "zod";

/**
 * Outbound-link gate. Content links (case-study links, contact channels, the
 * booking CTA) go through `safeHref` before reaching an `href`, so a mistyped
 * or hostile value (`javascript:`, `data:`, `http:`, `//host`, a bare path) is
 * dropped instead of rendered. Only https and mailto pass.
 *
 * Links that open another site must still carry rel="noopener noreferrer"
 * (and target="_blank" only with it); `externalLinkProps` is the one place that says so.
 */
const hrefSchema = z.url({ protocol: /^(https|mailto)$/ });

/** The value unchanged if it is an https: or mailto: URL, else null. */
export function safeHref(value: string | null | undefined): string | null {
  if (!value || !hrefSchema.safeParse(value).success) return null;
  // z.url() alone lets through whitespace, control characters, credentials and a bare "mailto:".
  if (/[\s\u0000-\u001f\u007f]/.test(value)) return null;
  const url = new URL(value);
  const ok = url.protocol === "mailto:" ? url.pathname.includes("@") : url.username === "" && url.password === "";
  return ok ? value : null;
}

/** Props for an `<a>` that leaves the site. mailto links open in the mail client, not a new tab. */
export function externalLinkProps(href: string): { target?: "_blank"; rel?: string } {
  return href.startsWith("mailto:") ? {} : { target: "_blank", rel: "noopener noreferrer" };
}
