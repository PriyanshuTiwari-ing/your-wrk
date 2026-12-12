export type CspOptions = {
  isDev: boolean;
  nonce?: string;
  frameSrc?: string[];
  connectSrc?: string[];
  imgSrc?: string[];
};

/**
 * Builds the Content-Security-Policy value. Pure: no I/O, no request access.
 *
 * `frameSrc`, `connectSrc` and `imgSrc` take third-party hosts only. The site
 * currently loads none (see docs/upgrade/INVENTORY.md), so callers pass nothing.
 */
export function buildCsp({
  isDev,
  nonce,
  frameSrc = [],
  connectSrc = [],
  imgSrc = [],
}: CspOptions): string {
  const scriptSrc = ["'self'"];
  if (nonce) scriptSrc.push(`'nonce-${nonce}'`, "'strict-dynamic'"); // never strict-dynamic without nonce
  if (isDev) scriptSrc.push("'unsafe-eval'");

  const directives: Record<string, readonly string[]> = {
    "default-src": ["'self'"],
    "script-src": scriptSrc,
    "style-src": isDev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    "style-src-attr": ["'unsafe-inline'"], // Motion SSR + next/image write style="" attributes
    "img-src": ["'self'", "data:", "blob:", ...imgSrc],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...connectSrc, ...(isDev ? ["ws:"] : [])],
    "media-src": ["'self'"],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "frame-src": frameSrc.length ? frameSrc : ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    "upgrade-insecure-requests": [],
    "report-uri": ["/api/csp-report"],
    "report-to": ["csp"],
  };

  return Object.entries(directives)
    .map(([name, values]) => (values.length ? `${name} ${values.join(" ")}` : name))
    .join("; ");
}
