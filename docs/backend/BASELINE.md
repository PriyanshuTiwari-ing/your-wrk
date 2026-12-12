# Backend track baseline

Recorded before any backend change, on branch `backend/0-baseline`, cut from `upgrade/2-performance` at `d22ef0c`. Working tree clean.

## Result: everything passes, so any failure from here on is a regression

| Check | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | exit 0 |
| Lint | `npm run lint` | exit 0 |
| Unit tests | `npm run test:unit` | 16 of 16 pass |
| Build | `npm run build` | exit 0 |
| Browser tests (visual baselines + CLS + privacy) | `npx playwright test` | 44 of 44 pass |
| Audit | `npm audit --audit-level=high` | 0 vulnerabilities |

There are no pre-existing errors to exempt.

## Toolchain
Node 22.23.5, npm 10.9.9, next 16.5.1, react 19.3.1, typescript 5.9.3, zod 4.6.7. Package manager: npm (`package-lock.json`).

## Layout decisions for this track
- No `src/` directory. Server code goes in `server/**`, routes in `app/**`, both at the repo root.
- Extend, do not replace: `/api/contact`, `proxy.ts`, `lib/security/rate-limit.ts` and `lib/security/csp.ts`.
- Keep `tests/unit/` and the Playwright visual tests passing.

## Already in place (do not recreate)
CSP builder and security headers (`lib/security/`), `proxy.ts` rate limiting for `/api/*`, request helpers (`assertSameOrigin`, `parseJson`), the contact form and `/api/contact` (Resend over `fetch`, honeypot, 3 s minimum fill time), the visitor counter routes, `env.ts` validation.

## Build output (route split)
Static: `/`, `/work/[slug]` (three slugs), `/_not-found`, `/icon.svg`, `/opengraph-image.png`, `/robots.txt`, `/sitemap.xml`. Dynamic: `/api/collect`, `/api/contact`, `/api/csp-report`, `/api/rum`, and the proxy for `/api/*`.
