import type { NextConfig } from "next";
import { projects } from "./data/portfolio";
import { buildCsp } from "./server/security/csp";
import { securityHeaders } from "./server/security/headers";

const isDev = process.env.NODE_ENV === "development";
const enforceCsp = process.env["CSP_ENFORCE"] === "1";
/** Cloudflare Turnstile: its script, and the challenge iframe it opens. Used by the contact form only. */
const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
/**
 * Where the admin uploads images (R2's S3 endpoint, a connect-src) and where they are shown from (the bucket's
 * public domain, an img-src and an images.remotePatterns entry). Read from the environment here because this file
 * cannot import env.ts; both are validated there. Unset (a build without R2) simply adds nothing.
 */
const r2Account = process.env["R2_ACCOUNT_ID"];
const r2Endpoint = r2Account ? `https://${r2Account}.r2.cloudflarestorage.com` : null;
const r2PublicUrl = (() => {
  try {
    return process.env["R2_PUBLIC_BASE_URL"] ? new URL(process.env["R2_PUBLIC_BASE_URL"]) : null;
  } catch {
    return null;
  }
})();

const trustedTypes = "require-trusted-types-for 'script'";

/**
 * Report-only by default. Static routes stay static: no per-request nonce, so
 * script integrity comes from SRI (`experimental.sri`) instead. Set
 * CSP_ENFORCE=1 to enforce the CSP; Trusted Types stays report-only either way.
 */
function cspHeaders() {
  const csp = buildCsp({
    isDev,
    enforce: enforceCsp,
    scriptSrc: [TURNSTILE_ORIGIN],
    frameSrc: [TURNSTILE_ORIGIN],
    connectSrc: r2Endpoint ? [r2Endpoint] : [],
    imgSrc: r2PublicUrl ? [r2PublicUrl.origin] : [],
  });
  return enforceCsp
    ? [
        { key: "Content-Security-Policy", value: csp },
        { key: "Content-Security-Policy-Report-Only", value: `${trustedTypes}; report-to csp` },
      ]
    : [{ key: "Content-Security-Policy-Report-Only", value: `${csp}; ${trustedTypes}` }];
}

/**
 * With Cache Components, notFound() inside a page runs after the prerendered
 * shell has been sent, so an unknown slug would answer 200. Rewriting unknown
 * /work/<slug> URLs to a path that matches no route makes the router answer a
 * real 404 before any rendering. The slug list comes from the content model.
 */
const knownSlugs = projects.map((project) => project.slug).join("|");
const unknownWorkSlug = `/work/:slug((?!(?:${knownSlugs})(?:/|$))[^/]+)`;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  typedRoutes: true,
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [75, 90],
    minimumCacheTTL: 2592000,
    remotePatterns: r2PublicUrl
      ? [{ protocol: r2PublicUrl.protocol === "http:" ? "http" : "https", hostname: r2PublicUrl.hostname, pathname: "/media/**" }]
      : [],
  },
  experimental: {
    sri: { algorithm: "sha256" },
    // app/global-not-found.tsx: the 404 for unmatched URLs, with the site chrome, without a root not-found.tsx.
    globalNotFound: true,
  },
  rewrites() {
    return Promise.resolve({ beforeFiles: [{ source: unknownWorkSlug, destination: "/__not-found" }] });
  },
  headers() {
    return Promise.resolve([
      { source: "/:path*", headers: [...securityHeaders, ...cspHeaders()] },
      // The admin area is never indexed, whatever a crawler is told elsewhere.
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
    ]);
  },
};

export default nextConfig;
