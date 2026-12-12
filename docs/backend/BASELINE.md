# Backend track baseline (sub-step 0.2)

| | |
|---|---|
| Recorded | 2026-12-12 19:51 UTC |
| Branch | `feat/backend-foundation` |
| Commit | `5f242cfb8dc02094d30e94e53a42d9eba2645f0e` (`5f242cf docs(backend): audit existing backend and add progress tracker`) |
| Working tree | clean before the run |
| Toolchain | Node 22.23.5, npm 10.9.9, next 16.5.1, react 19.3.1, typescript 5.9.3 |

Nothing was fixed in this step; this file only records the state. **Result: every check exits 0 and there are no pre-existing errors**, so any failure from here on is a regression.

## Commands and exit codes

| Command | Exit | Output |
|---|---|---|
| `npx tsc --noEmit` | 0 | none (no errors) |
| `npm run lint` | 0 | `> eslint`, no findings |
| `npm run build` | 0 | `env ok`, `✓ Compiled successfully in 515ms`, TypeScript finished, 19 static pages generated (route table below) |
| `npm run test:unit` | 0 | `# tests 16`, `# pass 16`, `# fail 0` (7 suites, about 2 s) |
| `npx playwright test` | 0 | `44 passed (51.8s)`: visual baselines, CLS = 0, no cookies or web storage; 5 routes on desktop 1440x900 and Pixel 7 |

Playwright ran against `npm run start` on the build above.

## Pre-existing errors

None. No file:line errors from `tsc`, no lint findings, no build warnings, no failing test.

One browser console message is known and unrelated to the backend: Chromium logs `Error with Permissions-Policy header: Unrecognized feature: 'bluetooth'` because `lib/security/headers.ts` includes `bluetooth=()`. It does not fail any test.

## Build route table (`npm run build`)

```
Route (app)
┌ ○ /
├ ○ /_not-found
├   /(.)work/[slug]
│ ├ ◐ /(.)work/[slug]
│ ├ ○ /(.)work/editorial-storefront
│ ├ ○ /(.)work/operations-dashboard
│ └ ○ /(.)work/support-triage-agent
├ ƒ /api/collect
├ ƒ /api/contact
├ ƒ /api/csp-report
├ ƒ /api/rum
├ ○ /icon.svg
├ ○ /opengraph-image.png
├ ○ /robots.txt
├ ○ /sitemap.xml
└   /work/[slug]
  ├ ◐ /work/[slug]
  ├ ○ /work/editorial-storefront
  ├ ○ /work/operations-dashboard
  └ ○ /work/support-triage-agent


ƒ Proxy (Middleware)

○  (Static)             prerendered as static content
◐  (Partial Prerender)  prerendered as static HTML with dynamic server-streamed content
ƒ  (Dynamic)            server-rendered on demand
```

| Route | Rendering |
|---|---|
| `/`, `/_not-found`, `/icon.svg`, `/opengraph-image.png`, `/robots.txt`, `/sitemap.xml` | Static |
| `/work/editorial-storefront`, `/work/operations-dashboard`, `/work/support-triage-agent` and their intercepted `/(.)work/…` twins | Static |
| `/work/[slug]`, `/(.)work/[slug]` (shells) | Partial prerender |
| `/api/collect`, `/api/contact`, `/api/csp-report`, `/api/rum` | Dynamic |
| Proxy (matcher `/api/:path*`) | Dynamic |

Later steps must keep every page above static or partial prerender; only API routes and new admin or auth routes may be dynamic.

## Already in place (do not recreate)
CSP builder and security headers (`lib/security/`), `proxy.ts` rate limiting for `/api/*`, request helpers (`assertSameOrigin`, `parseJson`), the contact form and `/api/contact` (Resend over `fetch`, honeypot, 3 s minimum fill time), the visitor counter routes, and `env.ts` validation. See `docs/backend/AUDIT.md`.

## Layout decisions for this track
No `src/` directory; server code goes in `server/**` and routes in `app/**` at the repo root. Extend `/api/contact`, `proxy.ts`, the rate limiter and the CSP rather than replacing them, and keep `tests/unit/` and the Playwright visual tests passing.

## Environment for the checks (changed in step 0.4)
From 0.4 every variable in `env.ts` is required, so `npm run build`, `npm run test:unit` and `npx playwright test` need them set. The numbers above were recorded before that. For local runs and CI use the fake values, which reach no real service:

```bash
set -a; . <(node scripts/print-dummy-env.mjs --shell); set +a
```

CI does this in the "Fake environment" step of `.github/workflows/quality.yml`. Playwright's web server and the unit tests load the same values from `scripts/dummy-env.mjs`. After the change: `tsc` and lint exit 0, 66 unit tests pass, the build exit 0 with an identical route table, and 44 Playwright tests pass.
