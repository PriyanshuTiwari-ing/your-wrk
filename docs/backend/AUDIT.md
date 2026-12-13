# Backend audit (sub-step 0.1)

Read-only inventory of the repository at `410874f` on branch `backend/0-baseline`. No source file was changed. No environment value was read or printed: the only env file in the repo is `.env.example` (names and comments only), and no `.env.local` exists.

`BACKEND_PLAN.md` is not in the repository, so the sub-step ids in `PROGRESS.md` come from the Phased Roadmap table in the task text, and titles are filled in as each step's block is supplied.

## a. Versions

| Package | Declared | Installed |
|---|---|---|
| next | 16.5.1 | 16.5.1 |
| react / react-dom | 19.3.1 | 19.3.1 |
| typescript | ^5 | 5.9.3 |
| zod | ^4.6.7 (direct) | 4.6.7 |
| eslint | ^10 | 10.17.0 |
| tailwindcss | 4.3.3 | 4.3.3 |
| motion | ^15.0.2 | 15.0.2 |
| lenis | ^1.3.30 | 1.3.30 |
| next-themes | ^0.4.6 | 0.4.6 |
| @upstash/redis | ^1.41.1 | 1.41.1 |
| @upstash/ratelimit | ^2.2.4 | 2.2.4 |
| web-vitals | ^6.2.3 | 6.2.3 |

Node 22.23.5, npm 10.9.9. No `engines` field in `package.json`.

- **Database, ORM, auth, email SDK, bot check, object storage:** none installed *when this audit was taken (0.1); the database stack was added in 1.1 and Better Auth in 1.4, see "Pinned versions"* (no drizzle, pg, postgres, neon, prisma, better-auth, resend, nodemailer, turnstile or aws-sdk packages). Email goes out through a plain `fetch` to Resend's REST API (`lib/contact/send.ts`), so there is no Resend package either.
- **Redis:** `@upstash/redis` and `@upstash/ratelimit` are used, optionally, for rate limiting and cookieless counters.

## b. Layout and alias

- `app/` is at the repository root. There is no `src/` directory. Server-side code lives in `lib/` (`lib/security`, `lib/contact`, `lib/telemetry`, `lib/seo`, `lib/redis.ts`) and `env.ts`; there is no `server/` directory yet.
- Alias: `"@/*": ["./*"]` in `tsconfig.json` (repo root, not `src`).
- Config files: `next.config.ts`, `eslint.config.mjs`, `tsconfig.json` (strict plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`), `postcss.config.mjs`, `playwright.config.ts`, `lighthouserc.json`. No `instrumentation.ts`, no `middleware.ts`.
- `proxy.ts` is at the root. Next config sets `cacheComponents`, `partialPrefetching`, `typedRoutes`, `experimental.sri`, security headers, and a rewrite that sends unknown `/work/<slug>` to `/__not-found`.

## c. Route handlers, server actions, API-like functions

There is **no `"use server"` anywhere**: no Server Actions. All four handlers export `POST` only (a `GET` returns 405).

| Path | Method | Purpose | Auth | Validation | Writes |
|---|---|---|---|---|---|
| `app/api/contact/route.ts` | POST | Contact form submission | no | yes: `contactSchema` (`z.strictObject`, `.max()` on every field, honeypot `company`, `startedAt` + 3 s minimum), `assertSameOrigin`, `parseJson` (32 KB, `application/json` only) | Sends one email through Resend (`lib/contact/send.ts`). **Nothing is stored**: no database, no queue. 503 when Resend env is unset, 502 when Resend fails |
| `app/api/collect/route.ts` | POST | Cookieless page-view counter | no | yes: strict `{ p, r? }`, `assertSameOrigin`, `parseJson` (16 KB). Early 204 when `ANALYTICS_ENABLED != "1"`, `Sec-GPC: 1` or a bot user agent | Upstash Redis only: `HINCRBY pv:<day> <path>`, `PFADD uv:<day>:<path> <visitor-hash>`, `HINCRBY ref:<day> <host>`, 400-day TTL on counters, `SET salt:<day> NX EX 172800`. Fails closed (records nothing) without Redis or `SITE_HOST` |
| `app/api/rum/route.ts` | POST | Web-vitals beacon | no | yes: array of strict metric objects, `.max(10)`, bounded strings, `assertSameOrigin`, `parseJson` (8 KB, accepts `text/plain` for `sendBeacon`). Same early 204 as collect | Writes nothing durable: one JSON log line per metric (`console.log`) |
| `app/api/csp-report/route.ts` | POST | Receives CSP violation reports | no | partial: content type must be `application/csp-report`, `application/reports+json` or `application/json`; body capped at 8 KB (413). **No schema and no origin check** (browsers send reports without a normal Origin) | Writes nothing durable: logs 20% of reports with `console.warn("csp_report", body)` |

Other API-like code: `proxy.ts` (rate limits non-safe methods on `/api/:path*`), `app/sitemap.ts`, `app/robots.ts`, `app/opengraph-image.png`, `app/icon.svg` (metadata files, read-only).

## d. Forms that submit data

| Component | Fields | Submit target |
|---|---|---|
| `components/islands/ContactForm.tsx` (rendered inside `components/Contact.tsx`) | `name`, `email`, `subject` (optional), `message`, hidden honeypot `company`, `startedAt` (set client-side on mount) | `fetch("/api/contact", { method: "POST" })` with a JSON body. UI states: idle, sending, success, failed, rejected (422/413), rate limited (429) |

It is the only `<form>` in the UI. The other submitting client code is `lib/telemetry/rum.ts`, driven by `components/islands/RumReporter.tsx` (mounted only when `ANALYTICS_ENABLED=1`): web-vitals batches to `/api/rum` (`text/plain` via `sendBeacon`) and a page view to `/api/collect` (`application/json`). Neither is a user-facing form.

## e. Where portfolio and case-study data is read

The single source is the typed module `data/portfolio.ts` (exports include `site`, `contact`, `bookingHref`, `nav`, `hero`, `workSection`, `projects`, `getProject`, `getNextProject`, `getProjectIndex`, `about`, `capabilitiesSection`, `capabilities`, `journeySection`, `milestones`, `personalDetail`, `quotes`, `contactSection`, `contactForm`, `getChannels`, `footer`, `showJourney`, `showProof`, `getSectionIndices`). It is static, imported at build time; there is no loader, fetch or database call.

| Reader | Uses |
|---|---|
| `app/(site)/page.tsx` | `projects`, `getSectionIndices`, `showJourney` |
| `app/(site)/work/[slug]/page.tsx`, `app/(site)/@drawer/(.)work/[slug]/page.tsx` | `getProject`, `projects` (`generateStaticParams`), `site` |
| `app/(site)/layout.tsx`, `app/robots.ts`, `app/sitemap.ts` | `site`, `projects` |
| `next.config.ts` | `projects` (builds the known-slug rewrite) |
| `components/Hero`, `About`, `Capabilities`, `Journey`, `Contact`, `Footer`, `Header`, `CaseStudyContent`, `ProjectVisual`, `components/islands/WorkIndex`, `ContactForm`, `HeaderClock` | their own section export |
| `lib/seo/schema.ts` | `about`, `capabilities`, `contact`, `site`, `Project` (JSON-LD) |
| `lib/telemetry/collect.ts` | `projects` (path normalization) |

All three case studies are marked as samples. A database-backed CMS would replace this one module and these readers.

## f. Existing security code

- **CSP builder** (`lib/security/csp.ts`): pure `buildCsp({ isDev, enforce, nonce?, frameSrc?, connectSrc?, imgSrc? })`. Directives: `default-src 'self'`, `script-src 'self'` (+ `'unsafe-eval'` in dev, nonce and `strict-dynamic` only if a nonce is passed), `style-src 'self'`, `style-src-attr 'unsafe-inline'`, `img-src 'self' data: blob:`, `font-src`, `connect-src 'self'`, `media-src`, `worker-src 'self' blob:`, `manifest-src`, `frame-src 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`, `report-uri /api/csp-report`, `report-to csp`; `upgrade-insecure-requests` only when enforced. **Report-only by default**; `CSP_ENFORCE=1` enforces. Enforcing is blocked by inline scripts (see `docs/upgrade/ADR-csp.md`, decision pending). No nonces, so routes stay static.
- **Header list** (`lib/security/headers.ts`, applied to `/:path*` by `next.config.ts`): Strict-Transport-Security (`max-age=63072000; includeSubDomains`, no `preload`), X-Content-Type-Options, Referrer-Policy `strict-origin-when-cross-origin`, COOP `same-origin`, CORP `same-site`, X-Frame-Options `DENY`, Origin-Agent-Cluster, Permissions-Policy, Reporting-Endpoints. No COEP. `poweredByHeader: false`. `scripts/check-headers.mjs` asserts them.
- **Rate limiter** (`lib/security/rate-limit.ts`, `lib/security/client-key.ts`): Upstash limiters `contact` (sliding window 5 per 10 min), `beacon` (token bucket 30/min, 60 max; `/api/rum`, `/api/collect`, `/api/csp-report`), `api` (sliding window 30 per min); `timeout: 400`, `analytics: false`, one shared `ephemeralCache`. Key = HMAC-SHA-256 of the client IP with `RATE_LIMIT_SECRET`, first 22 base64url characters. **Fails open** when Upstash or the secret is not configured, on timeout, or on error.
- **Proxy matcher** (`proxy.ts`): `["/api/:path*"]`. GET/HEAD/OPTIONS pass through. Other methods are counted; over the limit returns 429 with `Retry-After` and `RateLimit-*` headers. Node runtime, no database.
- **Request helpers** (`lib/security/request.ts`): `HttpError`, `assertSameOrigin` (Origin host must equal Host; missing or unparsable fails closed), `parseJson` (content type, size by header and by bytes read, JSON, schema; no Zod issues returned).
- **Env handling** (`env.ts`, `scripts/check-env.mjs`): `server-only`, a Zod `strictObject`, blank counts as unset, an invalid value throws; refinements require the three Upstash/secret variables together, the three Resend variables together, and `SITE_HOST` plus Upstash when analytics is on. `npm run build` runs `check:env` first.
- **Supporting code:** `lib/contact/escape-html.ts` (escapes every user field in the email body), `lib/telemetry/*` (daily salt, visitor hash, server timing), ESLint rules forbidding `dangerouslySetInnerHTML` outside the JSON-LD component, `eval`, `innerHTML` (via `eslint-plugin-no-unsanitized`).

## g. Environment variable names

All server-side; read only through `env.ts` (plus `next.config.ts`, `lib/security/*`, `lib/telemetry/*`, `app/api/*`, which the lint config exempts).

| Variable | Purpose |
|---|---|
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RATE_LIMIT_SECRET` | Rate limiting and counters (all three or none) |
| `RESEND_API_KEY`, `CONTACT_FROM_EMAIL`, `CONTACT_TO_EMAIL` | Contact email (all three or none) |
| `SITE_HOST` | Public host, used by analytics hashing |
| `CSP_ENFORCE` | `1` enforces the CSP (default report-only) |
| `ANALYTICS_ENABLED` | `1` turns on the cookieless counters and RUM |
| `NODE_ENV` | Runtime mode |

`NEXT_PUBLIC_*`: **none** are used. No secret appears in a Client Component: `env.ts` is `server-only`, and client code imports only `data/portfolio.ts` and public constants.

## h. Weaknesses

1. **Contact messages are not stored.** They exist only as an email. If Resend is down, unconfigured or rejects the call, the visitor sees an error and the message is lost. There is no retry, no outbox and no record for follow-up. (Open to the backend track: persistence.)
2. **No bot check beyond a honeypot and a 3-second timer.** No CAPTCHA or Turnstile on `/api/contact`.
3. **Rate limiting is off by default.** Without Upstash variables it fails open with a single warning, so `/api/contact` is unthrottled in that configuration. The limiter's key also trusts `x-real-ip`, then the first `x-forwarded-for` entry, which a client can set unless the host overwrites them.
4. **No authentication or admin surface exists.** Every route is public. There is no way to read submissions or edit content other than editing `data/portfolio.ts` and redeploying.
5. **`/api/csp-report` has no schema and no origin check.** It is bounded (8 KB, three content types, 20% sampling) but logs the whole parsed report body, which includes document and blocked URLs, so query strings could carry personal data. It is only rate limited when Upstash is configured.
6. **Console logging:** `console.warn("csp_report", body)` (above), `console.log` of one JSON line per RUM metric (path normalized, strings bounded, no IP or user agent), and `proxy.ts` logs the error message when a client key can't be built. No logging of the contact form body, name, email or message was found; `lib/contact/send.ts` logs only a status code or an error name.
7. **Origin check depends on the `Host` header.** `assertSameOrigin` compares `Origin` to `Host`; behind a proxy that rewrites `Host`, same-origin requests would be rejected, and a missing Origin (non-browser client) is rejected.
8. **Unverified paths:** the Resend send path has only been exercised against a stubbed `fetch`; the 429 path has run only against a mock Redis (`tests/unit/`), not Upstash.
9. **Unused weakness classes checked and clean:** no raw SQL (no database at all), no `eval`, no `innerHTML`; the single `dangerouslySetInnerHTML` is the JSON-LD script (`components/seo/json-ld.tsx`) with `<` escaped.

## i. Package manager and commands

Package manager: **npm** (`package-lock.json`; no `pnpm-lock.yaml`). `.npmrc` sets `min-release-age=1` and `ignore-scripts=true`.

| Task | Command |
|---|---|
| Install | `npm ci` |
| Build | `npm run build` (runs `check:env`, then `next build`) |
| Typecheck | `npx tsc --noEmit` |
| Lint | `npm run lint` |
| Unit tests | `npm run test:unit` (`node:test`, 16 tests in `tests/unit/`) |
| Browser tests | `npx playwright test` (needs a build; its web server runs `npm run start` on port 3000) |
| Header check | `npm run check:headers -- http://localhost:3000` |
| Env check | `npm run check:env` |

Baseline for all of these: `docs/backend/BASELINE.md` (every check passing, 0 audit findings).

## Moves (sub-step 0.7)

Every server-side helper above moved into `server/**` with `git mv` (history follows). Each old path now holds a one-line compatibility shim, `export * from "@/server/..."`, so every existing import keeps working. The shims are removed only after Phase 2 wires everything to the new paths. No `process.env` read existed in any moved file (they already used `env.ts`), so nothing needed `getEnv()`.

| Old path (now a shim) | New path | Note |
|---|---|---|
| `lib/redis.ts` | `server/db/redis.ts` | Upstash client (already `server-only`) |
| `lib/security/client-key.ts` | `server/security/client-key.ts` | HMAC of the client IP; added `server-only` |
| `lib/security/rate-limit.ts` | `server/security/rate-limit.ts` | limiters; added `server-only`, imports the moved Redis client |
| `lib/security/request.ts` | `server/security/request.ts` | `HttpError`, `assertSameOrigin`, `parseJson`; added `server-only` |
| `lib/security/csp.ts` | `server/security/csp.ts` | CSP builder. **No `server-only`**: `next.config.ts` loads it outside Next |
| `lib/security/headers.ts` | `server/security/headers.ts` | header set. **No `server-only`**: `next.config.ts` loads it outside Next |
| `lib/contact/escape-html.ts` | `server/email/escape-html.ts` | escapes user text for email HTML; added `server-only` |
| `lib/contact/send.ts` | `server/email/send-contact.ts` | Resend sender over `fetch` (already `server-only`); now imports the moved escaper and schema |
| `lib/contact/schema.ts` | `server/validators/contact.ts` | contact form Zod schema, used only on the server; added `server-only` |
| `lib/telemetry/collect.ts` | `server/services/telemetry/collect.ts` | counter keys, path normalizing, visitor hash (already `server-only`) |
| `lib/telemetry/salt.ts` | `server/services/telemetry/salt.ts` | daily salt in Redis (already `server-only`); imports the moved Redis client |
| `lib/telemetry/server-timing.ts` | `server/services/telemetry/server-timing.ts` | Server-Timing header builder; added `server-only` |

**Changed lines per file** (checked by diffing each moved file against its original): only the added `import "server-only";` line and the internal imports that follow the moved modules. Five files are byte-identical to the original.

**Deliberately not moved**
- `lib/telemetry/rum.ts`: browser code, loaded by `components/islands/RumReporter.tsx`; it is not a server helper.
- `lib/seo/schema.ts`: JSON-LD builder over static content, used by server components.
- `env.ts`, `env.client.ts`: stay at the repo root (decision: no `src/`).
- `proxy.ts` and `app/api/*/route.ts`: Next.js requires them at these paths. They still import through the shims.
- `data/portfolio.ts`: stays where it is; it becomes the seed and fallback content in Phases 1 and 2.
- `lib/utils.ts`, `lib/motion.ts`: UI helpers.

**Other changes in this step**
- `next.config.ts` imports `csp` and `headers` from `./server/security/*` directly. It runs outside Next's alias resolution, so it cannot use a shim.
- `eslint.config.mjs`: a `server/**` block forbids `process.env` with the message "Use getEnv()". The old exemptions for `lib/security`, `lib/telemetry` and `app/api` are removed (lint stays clean, which confirms nothing there read `process.env`).
- `tests/unit/hooks.mjs` mocks Redis at its new path, `@/server/db/redis`.

## Pinned versions (sub-step 1.1)

Chosen on **2026-12-12** with `npm view <pkg> version` and `npm view <pkg> dist-tags`. Each is the registry's `latest` tag, and I cross-checked that it is also the highest stable semver (no `-rc`, `-beta`, `-alpha` or canary). All are installed with `--save-exact`, so `package.json` has no `^` or `~` on them.

| Package | Pinned | Kind | Published | Age on 2026-12-12 |
|---|---|---|---|---|
| `drizzle-orm` | 0.45.4 | dependency | 2026-10-08 | 65 days |
| `drizzle-kit` | 0.31.11 | devDependency | 2026-09-21 | 82 days |
| `@neondatabase/serverless` | 1.2.2 | dependency | 2026-11-27 | 15 days |
| `ws` | 8.23.2 | dependency | 2026-12-09 | 3 days |
| `bufferutil` | 4.2.0 | dependency | 2026-11-07 | 35 days |
| `@types/ws` | 8.18.2 | devDependency | 2026-09-29 | 74 days |
| `pg` | 8.23.1 | dependency | 2026-09-30 | 73 days |
| `@types/pg` | 8.23.1 | devDependency | 2026-08-17 | 117 days |

**Cooldown.** `.npmrc` sets `min-release-age=1`, but npm 10.9.9 ignores that setting (it needs npm 11.10 or later), so I checked the publish dates by hand. Every pinned version is at least 3 days old.

**drizzle-orm is on 0.x, not 1.x.** Its `latest` tag is 0.45.4. The 1.0 line exists only under the `beta` (`1.0.0-beta.22`) and `rc` (`1.0.0-rc.6`) tags, so there is no stable 1.x to choose between, and the plan's "stop and ask which major" condition did not apply. `drizzle-kit` follows the same pattern: `latest` is 0.31.11 and `rc` is 1.0.0-rc.6. Revisit when 1.0 becomes stable.

**`pg` is a regular dependency**, as the step says, although only tests and admin scripts use it. It can move to devDependencies if nothing at runtime ends up importing it.

**`bufferutil` and `ignore-scripts=true`.** `.npmrc` disables install scripts, and `bufferutil` normally compiles a native addon on install. It ships prebuilt binaries, and `node-gyp-build` resolves the one for this platform at load time (checked: `mask` and `unmask` load, prebuild found), so no script is needed. If a platform has no prebuild, `ws` falls back to plain JavaScript.

### Known advisory (not fixed, by decision)

`npm audit` reports **4 moderate** findings, all one advisory: [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99), esbuild `<=0.24.2`, where esbuild's *development server* lets any website send requests to it and read the responses. The path is `drizzle-kit@0.31.11` → `@esbuild-kit/esm-loader` → `@esbuild-kit/core-utils` → `esbuild@0.18.20`.

- **Why it does not apply here:** `drizzle-kit` is a devDependency, a CLI that runs only on a developer machine or in CI. The vulnerable feature is esbuild's `serve` API, and nothing in that chain calls it: `@esbuild-kit/core-utils` uses only `build`, `transform` and `transformSync` (checked in `node_modules`), and `drizzle-kit`'s own bundle has no `serve` call. It is not part of the deployed app.
- **CI is unaffected:** the gate is `npm audit --audit-level=high`, which still exits 0. Before this step `npm audit` reported 0 findings, so this is a change worth knowing about.
- **Why not `npm audit fix --force`:** it proposes `drizzle-kit@0.18.1`, a downgrade of 13 minor versions, which is not a fix.
- **Why not an `overrides` entry:** forcing a newer esbuild under `@esbuild-kit/core-utils` would silently change dev-tooling behaviour, and it cannot be tested until a schema and `drizzle.config.ts` exist (1.2 onward). It remains an option if the finding must go away before then.
- **Upstream fix:** `drizzle-kit@1.0.0-rc.6` lists no runtime dependencies, so the chain should disappear when 1.0 is stable.

## Database access layer (sub-step 1.2)

| File | Role |
|---|---|
| `server/db/client.ts` | The only place that creates connections: `appPool` (`DATABASE_URL`, login role `savriol_app`) and `authPool` (`DATABASE_URL_AUTH`, `savriol_auth`), each `max: 5`, cached on `globalThis` so a dev hot reload opens no second set. Exports `appDb` and `authDb` (drizzle over the Neon driver, `ws` as the WebSocket). Never reads `DATABASE_URL_MIGRATE`. |
| `server/db/tx.ts` | `withTx(ctx, fn)` and `appDbForHealth()`. Every query runs in a transaction that starts with one `set_config` statement setting `role`, `app.user_id` and `app.request_id`, all bound parameters and transaction-local. |
| `server/db/schema/index.ts` | Empty barrel; the tables arrive in 1.4 to 1.6. |

**Enforced by ESLint, not by convention** (and locked in by `tests/unit/lint-rules.unit.ts`):
- Only `server/db/tx.ts` (and tests) may import `appDb`. Named, aliased, namespace, relative, re-export and `export *` forms are all rejected. `authDb` is allowed.
- No direct `fetch()`, `globalThis.fetch()` or `send*()` call inside a `withTx` callback. This catches direct calls only: a helper that fetches on the callback's behalf is not detected.

**Verified on a real database.** When this was written I ran the real `client.ts`, `tx.ts` and drizzle through the real Neon driver (via a throwaway WebSocket-to-TCP bridge, the same job as Neon's `wsproxy`) into a local Postgres 16.15 with the access model's roles: a `NOINHERIT` login role that is a member of `app_anon`, `app_admin` and `app_worker`, plus a table with row-level security keyed on `app.user_id`. All 27 checks passed:
- inside `withTx` the query runs as the group role while the session user stays `savriol_app`;
- after the transaction the same backend connection is back to `savriol_app` with role `none` and empty settings, so nothing leaks to the next user of a pooled connection;
- a query without `withTx` fails with `42501`, so a forgotten switch fails closed;
- policies see `app.user_id`; `app_admin` cannot write another user's row; `app_worker` has no privilege;
- an error in the callback rolls back, and an injection-shaped `userId` stays a plain string;
- 60 concurrent transactions over 5 connections never saw each other's role or ids;
- the same route code also ran correctly inside a real `next build` and `next start` (no bundling warnings for `ws` or `bufferutil`).

That script is not committed. The committed tests (`tests/unit/db.unit.ts`) run the same code on a recording fake pool and pin the exact SQL and parameters. Real-database integration tests belong to Phase 4.

**Findings for later steps**
1. **Drizzle 0.45 wraps driver errors.** A failed query throws `DrizzleQueryError`; the Postgres error is on `error.cause`, so map SQLSTATE codes from `error.cause.code` (for example `23505` to `CONFLICT`). Its `message` contains the **SQL text and the bound parameter values** (`Failed query: ... params: ...`). `toPublicError()` already hides it from clients, but the Phase 3 logger must never log `error.message` or `String(error)` for these errors, or parameter values (which can be personal data) end up in logs.
2. **The role boundary guards against a forgotten switch, not against SQL injection.** `savriol_app` is a member of all three group roles, so raw SQL running inside `withTx(app_anon)` can still run `set local role app_admin` (confirmed on the real database). What prevents it is that no raw SQL exists: Drizzle with bound parameters only, `sql.raw` forbidden (rule 13, and a test scans the source).
3. **Env is parsed when `client.ts` is imported** (it creates the pools at import, without connecting). Anything that imports `server/db/tx.ts` needs the environment set, as the unit tests and the build already provide. `getEnv()` is called lazily elsewhere.
4. **No connection timeout is configured.** Your spec fixed the pool options at `connectionString` and `max: 5`, and the driver's default is to wait indefinitely for a free connection. Consider `connectionTimeoutMillis` if a stuck database should fail a request quickly.
5. **`appDbForHealth()` resolves or rejects**; it runs `select 1` as the login role with no role switch, and exposes no database handle.

**Test support added:** `tests/unit/mock-neon.ts` (a recording fake `Pool` that re-exports the real driver) and two lines in `tests/unit/hooks.mjs` (swap the driver; resolve `./schema` to `schema/index.ts` the way TypeScript and Next do).

### Added in sub-step 1.4

| Package | Pinned | Kind | Published | Age on 2026-12-12 |
|---|---|---|---|---|
| `better-auth` | 1.7.30 | dependency | 2026-12-07 | 5 days |
| `@better-auth/passkey` | 1.7.30 | dependency | 2026-12-07 | 5 days |

Both are the registry's `latest` and the highest stable version. In this version the passkey plugin is a separate package, so it is installed alongside the core. The install added 46 packages and removed or changed none; all come from `registry.npmjs.org`, none has an install script, and `npm audit` is unchanged (the same single moderate advisory as in 1.1).

## Auth schema (sub-step 1.4)

| File | Role |
|---|---|
| `server/db/schema/auth.ts` | Six tables: `user`, `session`, `account`, `verification`, `two_factor`, `passkey`. Re-exported from `server/db/schema/index.ts`. |
| `server/db/client.ts` | `authDb` now takes only `./schema/auth` as its schema (the placeholder from 1.2 is gone); `appDb` takes the whole barrel. |
| `drizzle/0000_auth_tables.sql` | The first migration: six `CREATE TABLE`, four foreign keys, seven indexes, nothing else. Generated, never edited. |
| `tests/unit/auth-schema.unit.ts` | Compares the schema to the library's own table definitions (see below), plus the migration and a drift guard. |

**How the schema was derived.** Not from documentation: I asked the installed Better Auth 1.7.30 for its tables (`getAuthTables` from `better-auth/db`, with the admin, two-factor and passkey plugins) and for the Drizzle code its generator writes for Postgres. This schema follows that output, with three deliberate differences: every timestamp is `timestamptz` (the generator writes plain `timestamp`); `user.role` is `NOT NULL DEFAULT 'user'` with a check limiting it to `user` and `admin` (the generator writes a nullable column); and the relations block is left out because it uses `defineRelationsPart`, which the pinned Drizzle 0.45.4 does not export (checked). Property names are camelCase and column names snake_case, as the library's adapter and generator expect.

**Verified on a real database** (a throwaway local Postgres 16, not any real environment). Drizzle's own migrator applied `drizzle/` cleanly. In the catalog: 15 `timestamptz` columns and no plain timestamp; `role` is `text NOT NULL DEFAULT 'user'`; the unique, check and foreign-key constraints exist. In behaviour: `'root'` and `'user,admin'` are rejected, duplicate emails and session tokens are rejected, an orphan session is rejected, and deleting a user cascades through all four child tables. Then Better Auth itself ran on this schema, and all 14 steps passed: email sign-up and sign-in, session read-back, the admin plugin (a plain user is refused; list, create, setRole, ban and unban with expiry, impersonation writing `session.impersonated_by`), two-factor enrolment, passkey and verification round-trips with exact timestamps, and cascade deletion.

**Checked again against the CLI (sub-step 2.9).** `npx auth@1.7.30 generate` (the package that replaced `@better-auth/cli`, whose last release is 1.4.21 and does not match 1.7.30) was run on a copy of the config with the same admin, two-factor and passkey plugins, because the CLI cannot load a config that imports `server-only`. Its output and `server/db/schema/auth.ts` have the same tables, columns, constraints, foreign keys and indexes. The only differences are the three deliberate ones above (`timestamptz`, `role` as `NOT NULL DEFAULT 'user'` with a check, no relations block), so no migration was needed.

**Findings for later steps**
1. **Two-factor has three columns that older documentation omits**, `verified`, `failed_verification_count` and `locked_until`, because this version of the library defines them.
2. **Better Auth's own schema check verifies only that tables and columns exist.** It runs by default (`advanced.database.validateSchema`) and throws a "Drizzle schema mismatch", but a changed type, a dropped `NOT NULL`, a dropped `UNIQUE` and a missing index all pass it (tested). The unit test therefore compares every column's type, nullability, uniqueness, default, index and foreign key to the library's definition.
3. **The role check does real work.** With the constraint removed, Better Auth (default admin plugin) accepted `setRole('superuser')` and the multi-role form `['admin','user']` (stored as `admin,user`). With it, the database refuses both. The refusal reaches the caller as a raw database error, so the app should validate roles first with `USER_ROLES` (exported from `auth.ts`) and answer a `VALIDATION` error.
4. **Emails are normalized by the library.** A mixed-case sign-up is stored lower-case, a duplicate in another case is refused, and sign-in is case-insensitive, so the case-sensitive `UNIQUE (email)` is enough for everything that goes through Better Auth. A direct database write would bypass that.
5. **`user` is a reserved word.** Drizzle quotes it; raw SQL, policies and grants must write `"user"`.
6. **Personal and sensitive columns need restricted grants** (access model: the auth role only): `session.ip_address` and `user_agent` (personal data), `account.password` (a hash) and the OAuth tokens, `two_factor.secret` and `backup_codes`, `passkey.public_key`. The library has `advanced.ipAddress.disableIpTracking` but documents turning it off as "a security risk" that "may expose your application to abuse", so whether to keep IP addresses is a Phase 2 decision.
7. **Better Auth telemetry is off by default**: it needs `BETTER_AUTH_TELEMETRY` or `telemetry.enabled`. Do not set either.
8. **No relations are defined.** If the Phase 2 configuration enables joins, they need Drizzle relations, and a newer Drizzle than the pinned one.

## Content mapping (sub-step 1.5)

`server/db/schema/content.ts` holds `media_assets`, `case_studies` and `case_study_revisions` plus the enums `content_status` and `upload_status`; `drizzle/0001_content_tables.sql` creates them (two enums, three tables, four foreign keys, two indexes, nothing else). `data/portfolio.ts` is not touched. `tests/unit/content-mapping.ts` implements the mapping below as code, and `tests/unit/content-schema.unit.ts` fails if a `Project` field is added without a place to live.

**Placement rule.** A scalar that a list, a filter or the SEO code uses, or that needs a database constraint, is a typed column. The long-form body of the detail page is `content` (JSON, plain text only). I read where each field is used: `WorkIndex` shows `domain`, `sample`, `outcome` and `year`; `lib/seo/schema.ts` uses `sample`, `outcome`, `year`, `role` and `tags`; `context`, `architecture`, `result`, `metrics` and `links` appear only on the detail page; `visual` and `cover` feed `ProjectVisual` on both.

| `Project` field (`data/portfolio.ts`) | Stored in | Notes |
|---|---|---|
| `slug` | `case_studies.slug` | Unique; lower-case words joined by single hyphens (the router matches case-insensitively). |
| `title` | `case_studies.title` | |
| `outcome` | `case_studies.summary` | The one-line outcome on the index row and in the page description. |
| `client` | `case_studies.client_name` | Nullable. |
| `year` | `case_studies.year` | **Integer.** The frontend type is a string; the mapping converts with `Number()` and back with `String()`. A range such as `"2024-2026"` cannot be stored, and the seed refuses it. |
| `tags` | `case_studies.tech_tags` | `text[]`, GIN-indexed. |
| `domain` | `case_studies.domain` | **Added**, nullable. Shown on the index row. |
| `role` | `case_studies.role` | **Added**, nullable. |
| `sample` | `case_studies.is_sample` | **Added**, `NOT NULL DEFAULT false`. Drives the "Sample" tag and keeps the page out of the JSON-LD. All three current projects are `true`. |
| `visual` | `case_studies.visual` | **Added**, `NOT NULL`, no default, limited by a check to `storefront`, `dashboard` or `pipeline`. A typed column so lists need not load `content`. |
| `links.live`, `links.repo`, `links.demo` | `live_url`, `repo_url`, `demo_url` | **Added**, nullable. Typed columns so a check can refuse anything but `https://`: they render as `href`s, and JSON cannot carry that guarantee. |
| `context`, `architecture`, `result` | `content.context`, `content.architecture`, `content.result` | Plain text. |
| `metrics` | `content.metrics` | `{ label, before: string \| null, after }[]`. A `null` `before` survives the round trip (the third project has one). |
| `cover` | `case_studies.cover_media_id` and `media_assets.alt` | `null` for all three projects today. A real cover needs a `media_assets` row first (`r2_key`, `alt`); how a `/public/work/<slug>/` path becomes an R2 key is a decision for step 1.12 or Phase 2, so the mapping code refuses a non-null cover instead of guessing. |
| position in the list | `case_studies.display_order` | 0-based. The public listing uses the partial index on `(display_order, id)` where `status = 'published' and deleted_at is null`. |
| (none) | `status`, `version`, `published_at`, `deleted_at`, revisions | The publishing workflow; the frontend has no equivalent. The seed publishes each project (`status = 'published'`, `published_at` set). |

**Verified on a real database** (a throwaway local Postgres 16, deleted afterwards). Drizzle's migrator applied both migrations. 56 behaviour checks passed: each constraint accepts what it should and refuses what it should (the 8 MiB bound at both edges, uppercase or short hashes, nine malformed slugs, `javascript:`, `data:`, `http:` and protocol-relative links, a published row without a date, a non-object `content`), `ON DELETE SET NULL` for the cover and the authors, `ON DELETE CASCADE` for revisions, and both indexes are chosen by the planner for the queries they exist for. The three real projects were seeded through Drizzle and read back **deep-equal** to `data/portfolio.ts`.

**Where this goes beyond your column list**, so you can veto any of it:
- Seven added columns (`domain`, `role`, `is_sample`, `visual`, `live_url`, `repo_url`, `demo_url`), as the mapping above explains.
- `case_studies.status` is `NOT NULL` (the spec gave only a default).
- `created_by` on `media_assets` and `case_study_revisions` is `ON DELETE SET NULL`, so deleting an author's account is not blocked by their uploads and edits.
- Extra checks: `sha256_hex` must be 64 lower-case hex characters; `content` and `snapshot` must be JSON objects; `version > 0`; a `published` row must have `published_at`; the three links must be `https://`.

**Things to know for later steps**
- **`slug` stays reserved after a soft delete.** It is plainly unique, as specified, so a deleted case study's slug cannot be reused unless its row is removed.
- **`updated_at` is bumped by Drizzle (`$onUpdate`), not by a database trigger.** An update made any other way will not change it.
- **No row-level security, grants or privileges exist yet** on these tables. Until the later steps add them, no application role can read them.
- **`content` is plain text, never HTML.** The database enforces only that it is an object; the Zod validators of Phase 2 must restrict its shape and keep text out of markup.

## Route groups (sub-step 2.12)

`app/layout.tsx` is gone. There are two root layouts, so the admin area never downloads the public site's code:

| Path | What it is |
|---|---|
| `app/(site)/layout.tsx` | The public root layout: metadata, then `RootDocument` and `SiteChrome` (header, footer, JSON-LD, Motion, Lenis, the `@drawer` slot). `page.tsx`, `work/` and `@drawer/` moved under `(site)/`; URLs are unchanged. |
| `app/(admin)/layout.tsx` | The admin root layout: `RootDocument` only. The admin pages are in `app/(admin)/admin/`. |
| `app/_document.tsx`, `app/_fonts.ts` | The shared `<html>`/`<body>`, fonts, theme provider and `globals.css`. |
| `app/_site-chrome.tsx` | The public chrome, previously inline in the root layout. |
| `app/global-not-found.tsx` (`experimental.globalNotFound`) | The 404 for unmatched URLs, in the site chrome. It replaces `app/not-found.tsx`, whose client imports would have been downloaded by every page, admin included. `app/_not-found-content.tsx` holds the content. |

Checked on the production build: the rendered HTML of `/` and `/work/editorial-storefront` is the same as before the move (scripts, comments and the generated font class names aside), the admin pages' chunks contain no Lenis or Motion, and a 404 answers 404 with the site chrome. Differences: `og:image` is now the explicit `/opengraph-image.png` (no cache-busting query, no `og:image:type`), and the 404 page no longer carries the site's Open Graph tags (it is `noindex`).

## Compatibility re-exports removed (sub-step 2.17)

Of the twelve one-line re-exports left by 0.7, three had no importer left and were deleted: `lib/security/csp.ts`, `lib/security/headers.ts` and `lib/contact/escape-html.ts`. The other nine are still imported, by `proxy.ts` and the routes under `app/api/` (`collect`, `contact`, `rum`), and stay until those imports move to `@/server/...`.
