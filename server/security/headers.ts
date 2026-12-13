/**
 * Static security headers, applied to every path by `headers()` in next.config.ts.
 *
 * - Strict-Transport-Security omits `preload`. Preload is effectively
 *   irreversible and is only safe once every subdomain of the final domain is
 *   known to serve HTTPS. Add it then, not before.
 * - Cross-Origin-Embedder-Policy is intentionally not set.
 * - Reporting-Endpoints names the endpoint that the CSP `report-to csp`
 *   directive in ./csp.ts refers to.
 */
export const securityHeaders: readonly { key: string; value: string }[] = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-site" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Origin-Agent-Cluster", value: "?1" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=(), browsing-topics=(), fullscreen=(self)",
  },
  { key: "Reporting-Endpoints", value: 'csp="/api/csp-report"' },
];
