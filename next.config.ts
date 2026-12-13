import type { NextConfig } from "next";
import { projects } from "./data/portfolio";
import { buildCsp, integrationSources } from "./lib/security/csp";
import { securityHeaders } from "./lib/security/headers";

const isDev = process.env.NODE_ENV === "development";
const enforceCsp = process.env["CSP_ENFORCE"] === "1";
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
    ...integrationSources({
      turnstile: Boolean(process.env["TURNSTILE_SITE_KEY"]),
      r2Endpoint: process.env["R2_ENDPOINT"] || undefined,
      r2PublicBase: process.env["R2_PUBLIC_BASE_URL"] || undefined,
    }),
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

/**
 * Pins Server Actions' own Origin-vs-Host check to the canonical host, which
 * matters behind a proxy that rewrites Host. next.config cannot import env.ts,
 * so this reads APP_URL directly (env.ts has already validated it by build time).
 * bodySizeLimit stays at the 1 MB default.
 */
function appHost(): string[] {
  const raw = process.env["APP_URL"];
  if (!raw) return [];
  try {
    return [new URL(raw).host];
  } catch {
    return [];
  }
}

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
  },
  experimental: {
    sri: { algorithm: "sha256" },
    serverActions: { allowedOrigins: appHost() },
  },
  rewrites() {
    return Promise.resolve({ beforeFiles: [{ source: unknownWorkSlug, destination: "/__not-found" }] });
  },
  headers() {
    return Promise.resolve([{ source: "/:path*", headers: [...securityHeaders, ...cspHeaders()] }]);
  },
};

export default nextConfig;
