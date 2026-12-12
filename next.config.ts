import type { NextConfig } from "next";
import { buildCsp } from "./lib/security/csp";
import { securityHeaders } from "./lib/security/headers";

const isDev = process.env.NODE_ENV === "development";
const enforceCsp = process.env.CSP_ENFORCE === "1";
const trustedTypes = "require-trusted-types-for 'script'";

/**
 * Report-only by default. Static routes stay static: no per-request nonce, so
 * script integrity comes from SRI (`experimental.sri`) instead. Set
 * CSP_ENFORCE=1 to enforce the CSP; Trusted Types stays report-only either way.
 */
function cspHeaders() {
  const csp = buildCsp({ isDev });
  return enforceCsp
    ? [
        { key: "Content-Security-Policy", value: csp },
        { key: "Content-Security-Policy-Report-Only", value: `${trustedTypes}; report-to csp` },
      ]
    : [{ key: "Content-Security-Policy-Report-Only", value: `${csp}; ${trustedTypes}` }];
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    sri: { algorithm: "sha256" },
  },
  async headers() {
    return [{ source: "/:path*", headers: [...securityHeaders, ...cspHeaders()] }];
  },
};

export default nextConfig;
