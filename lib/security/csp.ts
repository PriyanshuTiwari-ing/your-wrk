export type CspOptions = {
  isDev: boolean;
  /** True when the header is enforced. `upgrade-insecure-requests` is ignored (and logged as a console error) in a report-only policy. */
  enforce?: boolean;
  nonce?: string;
  scriptSrc?: string[];
  frameSrc?: string[];
  connectSrc?: string[];
  imgSrc?: string[];
};

/**
 * Builds the Content-Security-Policy value. Pure: no I/O, no request access.
 *
 * `scriptSrc`, `frameSrc`, `connectSrc` and `imgSrc` take third-party origins
 * only, and only from `integrationSources`. Nothing is added unless that
 * integration is configured, so a bare checkout has the original policy.
 */
export function buildCsp({
  isDev,
  enforce = false,
  nonce,
  scriptSrc: extraScriptSrc = [],
  frameSrc = [],
  connectSrc = [],
  imgSrc = [],
}: CspOptions): string {
  const scriptSrc = ["'self'", ...extraScriptSrc];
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
    ...(enforce ? { "upgrade-insecure-requests": [] } : {}),
    "report-uri": ["/api/csp-report"],
    "report-to": ["csp"],
  };

  return Object.entries(directives)
    .map(([name, values]) => (values.length ? `${name} ${values.join(" ")}` : name))
    .join("; ");
}

export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

export type IntegrationConfig = {
  /** True when a Turnstile site key is configured: the widget loads its script and renders in a frame. */
  turnstile?: boolean;
  /** R2 S3 endpoint the browser uploads to (presigned PUT), e.g. https://<account>.r2.cloudflarestorage.com */
  r2Endpoint?: string | undefined;
  /** Public base URL images are served from. */
  r2PublicBase?: string | undefined;
};

/** The origin of an https URL, or a thrown error. Never a path, query, credentials or a non-https scheme. */
function httpsOrigin(name: string, value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not a URL`);
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(`${name} must be an https URL without credentials`);
  }
  return url.origin;
}

/**
 * The only CSP additions the integrations may make, each tied to one directive:
 *   Turnstile  -> script-src and frame-src (challenges.cloudflare.com)
 *   R2 endpoint -> connect-src
 *   R2 public base -> img-src
 * Throws on a malformed value so a typo fails loudly instead of silently
 * leaving a feature blocked, or worse, widening the policy.
 */
export function integrationSources({ turnstile = false, r2Endpoint, r2PublicBase }: IntegrationConfig) {
  return {
    scriptSrc: turnstile ? [TURNSTILE_ORIGIN] : [],
    frameSrc: turnstile ? [TURNSTILE_ORIGIN] : [],
    connectSrc: r2Endpoint ? [httpsOrigin("R2_ENDPOINT", r2Endpoint)] : [],
    imgSrc: r2PublicBase ? [httpsOrigin("R2_PUBLIC_BASE_URL", r2PublicBase)] : [],
  };
}
