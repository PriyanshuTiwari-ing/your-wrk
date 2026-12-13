# Backend progress

Branch: `feat/backend-foundation` (0.1 was done on `backend/0-baseline`). Baseline: `docs/backend/BASELINE.md`. Inventory: `docs/backend/AUDIT.md`.

A sub-step is ticked here in the same commit that completes it. A commit cannot contain its own hash, so the entry names the commit by its message; `git log --oneline -- <file>` finds the hash. Titles are added as each sub-step's block is supplied (`BACKEND_PLAN.md` is not in the repository).

## Phase 0 — Audit, branch, environment safety, clean folder structure

- [x] 0.1 Backend audit (read-only) — commit: `docs(backend): audit existing backend and add progress tracker`
- [x] 0.2 Feature branch and green baseline — commit: `docs(backend): record pre-existing baseline`
- [x] 0.3 Project memory and loop-safe hooks — commit: `chore(claude): add project rules and loop-safe guard hooks` (both hooks registered: the baseline has no `tsc` errors)
- [x] 0.4 Strict environment variable schema — commit: `feat(env): add strict server and client environment schemas` (all variables required, as chosen; root `env.ts`, no `src/`)
- [x] 0.5 .env.example and secrets hygiene — commit: `chore(env): add documented .env.example and env check script` (also adds `.gitleaks.toml`: CI's history scan flagged a fake test value from an earlier commit)
- [x] 0.6 Backend folder architecture and shared primitives — commit: `feat(server): add backend folder structure, error model and typed results` (`server/` and `shared/` at the repo root, no `src/`)
- [x] 0.7 Migrate existing backend code into the new structure — commit: `refactor(server): move backend helpers into src/server with compatibility re-exports` (paths are `server/**`, no `src/`; moves recorded in `AUDIT.md`)

## Phase 1 — Schema, migrations, database roles, real RLS, seed, rollback

- [x] 1.1 Install and pin database dependencies — commit: `chore(db): pin drizzle, neon driver and tooling` (drizzle-orm 0.45.4 and drizzle-kit 0.31.11: latest stable is 0.x, 1.0 is still rc; one moderate dev-only esbuild advisory recorded in `AUDIT.md`)
- [x] 1.2 Database clients with role-scoped transactions — commit: `feat(db): add neon pools and role-scoped transaction helper` (`appDb` import and network-in-transaction enforced by ESLint; verified on a real Postgres 16, see `AUDIT.md`)
- [x] 1.3 Drizzle Kit config and migration folder — commit: `chore(db): configure drizzle-kit and migration conventions` (config also rejects pooled hosts and app roles; empty journal generated so the migrator can read the folder; rules in `docs/backend/MIGRATIONS.md`)
- [x] 1.4 Auth schema (Better Auth compatible) — commit: `feat(db): add auth tables schema` (six tables derived from Better Auth 1.7.30 itself and checked against it; first migration `0000_auth_tables`; verified on a real Postgres)
- [x] 1.5 Portfolio content schema — commit: `feat(db): add case study, revision and media schema` (migration `0001_content_tables`; the three existing projects seed losslessly, verified on a real Postgres; mapping in `AUDIT.md`)
- [ ] 1.6
- [ ] 1.7
- [ ] 1.8
- [ ] 1.9
- [ ] 1.10
- [ ] 1.11
- [x] 1.12 Idempotent seed from existing portfolio data — commit: `feat(db): add idempotent content seed from existing portfolio data` (`scripts/db-seed.ts`, `data/seed-fallback.ts`; owner connection, writes as `app_admin`; verified twice on a real Postgres 16 with a non-superuser owner)
- [x] 1.13 Rollback workflow — commit: `docs(db): add rollback workflow and applied-migration verifier` (`docs/backend/MIGRATIONS.md` "Rollback", `npm run db:verify`; the practice ran on a local Postgres 16, the Neon restore is for you to run)

## Phase 2 — Validation, intake pipeline, email, auth, admin, CMS, media

- [x] 2.1 Shared and server validators — commit: `feat(validation): add shared inquiry and case study schemas` (`shared/validators/`, `server/validators/common.ts`, no `src/`; `projectType` is free text because the form has no such field, content matches the stored fixed-key shape)
- [x] 2.2 Turnstile verification service — commit: `feat(security): add turnstile verification with timeout` (`server/security/turnstile.ts`; verified with a mocked Cloudflare, the live test-key check needs a network that reaches `challenges.cloudflare.com`)
- [x] 2.3 Anti-spam and IP hashing — commit: `feat(security): add honeypot, timing check and keyed ip hashing` (`server/security/client-ip.ts` reuses the rate limiter's `clientIp`; `anti-spam.ts`)
- [x] 2.4 Idempotency service — commit: `feat(services): add transactional idempotency service` (`server/services/idempotency.ts`; an expired key is taken over in the same statement; `AppError` gained `retryAfter`; verified on a real Postgres 16 under RLS, concurrency proof stays in 4.5)
- [x] 2.5 Inquiry creation service — commit: `feat(services): add atomic inquiry creation with outbox and audit` (`server/services/inquiries.ts`; verified end to end on a real Postgres 16 under RLS: replay, mismatch, no personal data in outbox, audit or idempotency rows)
- [ ] 2.6
- [x] 2.7 Email templates and sender — commit: `feat(email): add react email templates and resilient resend sender` (`server/email/templates/`, `server/email/send.ts`; `resend` 6.44.0 and `@react-email/components` 1.0.12, whose `render` is bundled; email copy added to `CONTENT_BRIEF.md` and `data/portfolio.ts`; `render` checked inside a real `next build` route handler; `npm run email:preview`)
- [x] 2.8 Outbox processor and cron sweeper — commit: `feat(jobs): add outbox processor with backoff, dead-letter and cron sweeper` (`server/jobs/outbox.ts`, `app/api/cron/outbox/route.ts`, `vercel.json` daily, see `docs/upgrade/PR-open-decisions.md` 4; `claimBatch` now also reclaims stuck rows and counts the attempt; verified on a real Postgres 16 with stubbed email sends)
- [x] 2.9 Better Auth server configuration — commit: `feat(auth): configure invite-only better-auth with mfa, passkeys and rate limits` (`server/auth/auth.ts`, `server/auth/secondary-storage.ts`; Better Auth 1.7.30 option differences noted in the file; schema re-checked with `auth@1.7.30 generate`, no migration needed)
- [x] 2.10 Auth route, client and admin bootstrap — commit: `feat(auth): add auth route, admin client and bootstrap script` (`app/api/auth/[...all]/route.ts`, `lib/auth-client.ts`, `scripts/create-admin.ts`, `npm run admin:create`; bootstrap verified on a real Postgres 16: first run creates the admin, the second refuses, `--force-additional` allows another)
- [x] 2.11 Authorization guards and proxy redirect — commit: `feat(auth): add server-side admin guards and optimistic proxy redirect` (`server/security/auth-guard.ts`, `proxy.ts` matcher now covers pages, rate limiting still `/api/` only; checked on a real `next start`)
- [x] 2.12 Isolated admin shell and login — commit: `feat(admin): add isolated admin shell, login and mfa setup` (two root layouts: `(site)` and `(admin)`, see `AUDIT.md` "Route groups"; `qrcode.react` 4.2.0 added for the setup QR; the guard lives in `(protected)/layout.tsx`, not `admin/layout.tsx`, because a guard there would also wrap the sign-in page; the sign-in and TOTP flow has not been run end to end)
- [x] 2.13 Leads management — commit: `feat(admin): add lead management with keyset pagination and occ` (`server/services/admin-leads.ts`, pages and action under `app/(admin)/admin/(protected)/leads/`, `GET /api/admin/leads`; no free-text note on a status change, because audit metadata must stay free of personal data; paging, two-tab conflict and the audit row verified on a real Postgres 16; a forged cookie gets 401 JSON from `/api/admin/leads`)
- [x] 2.14 Case study CMS — commit: `feat(admin): add case study cms with revisions, occ and tag invalidation` (`server/services/admin-case-studies.ts`, `app/(admin)/admin/(protected)/case-studies/`, `server/cache-tags.ts`; revisions, two-tab conflict, slug conflict, rollback as a new version and audit rows verified on a real Postgres 16; the public pages read the database from 2.15, until then the tags are invalidated but nothing is tagged yet)
- [x] 2.15 Public read path with fallback — commit: `feat(content): serve public portfolio from database with cached fallback` (`server/services/public-content.ts`; with an unreachable database the build still prerenders `/` and `/work/*` as static and logs the warning; two limits recorded in `docs/upgrade/PR-open-decisions.md` 5: the unknown-slug rewrite and the frozen `CaseStudyContent` next-project lookup still use the bundled list; the database read path was not run end to end inside Next)
- [x] 2.16 Secure media uploads — commit: `feat(media): add admin-only r2 uploads with signed urls and magic-byte verification` (`server/storage/`, `server/services/media.ts`, `/api/admin/media/{presign,finalize}`, `/admin/media`, `docs/backend/DEPLOY.md`; pinned `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` 3.1189.0, `file-type` 22.3.0, `image-size` 2.3.0; finalize flow verified on a real Postgres 16 with an in-memory stand-in for R2, live R2 not reachable from the build environment)
- [x] 2.17 Enforce MFA and session hygiene — commit: `feat(auth): enforce mfa, fresh-session checks and session management` (`server/auth/policy.ts`, `hooks.ts`, `requireFreshSession`, `/admin/security`, `docs/backend/AUTH.md`; stale-session refusal, revoked session signed out, and the security audit rows verified against the real library on a real Postgres 16; three unused 0.7 shims removed)

## Phase 3 — Rate limits, origin checks, CSP alignment, logging, resilience, webhooks

- [ ] 3.1
- [ ] 3.2
- [ ] 3.3
- [ ] 3.4
- [ ] 3.5
- [ ] 3.6
- [ ] 3.7
- [ ] 3.8

## Phase 4 — Unit, integration, RLS, auth and E2E tests; health; CI; backup; launch

- [x] 4.1 Test infrastructure — commit: `test: add vitest projects and real postgres/redis container harness` (`vitest.config.ts` unit and integration projects; testcontainers Postgres 17 and Redis 7 behind SRH; the owner role migrates, `savriol_app` and `savriol_auth` are `NOBYPASSRLS`; `npm run test:node` is the older `node:test` suite)
- [x] 4.2 Unit tests — commit: `test: add unit tests for validation, spam, idempotency, errors, resilience and logging` (143 tests; `server/security/**` at 98.9% lines; `server/resilience.ts` and `server/log/logger.ts` brought over from the observability branch)
- [x] 4.3 RLS tests, anonymous role — commit: `test(rls): prove app_anon allowed and denied paths with real roles` (open finding: any group role can be reached with `SET ROLE` from inside a transaction, because `savriol_app` is a member of all three)
- [x] 4.4 RLS tests, admin, worker, auth and audit immutability — commit: `test(rls): prove admin, worker and auth role boundaries and audit immutability`
- [x] 4.5 Concurrency and service tests — commit: `test: prove idempotency, skip-locked outbox, occ and atomicity under concurrency` (the integration project runs the real db client over a `pg`-backed stand-in for the Neon driver)
- [x] 4.6 Auth guard and rate-limit tests — commit: `test: prove admin guards and rate limits with real auth sessions and redis` (the Redis-outage case is not tested: the limiters fail open by design, unlike the step text; waiting on a decision. A ban made in SQL is not seen until the Redis session snapshot expires; bans through the API revoke the session)
- [ ] 4.7 (not started: the contact form is not yet wired to `/api/inquiries`, so the lead-submission test cannot be written as specified; needs its own step first)
- [x] 4.8 Health endpoints — commit: `feat(ops): add liveness and readiness probes without topology leaks` (`/api/health`, `/api/health/ready`, `server/health.ts`, `docs/backend/HEALTH.md`; the cron bearer check moved to `server/security/cron-auth.ts`; outbox lag measured from `next_attempt_at`, threshold 15 min; the readiness result is shared for 5 s; checked with `curl` against a production build, but the database leg of that run could not be green because the Neon driver cannot reach a plain Postgres container, so that leg is covered by the integration tests)
- [x] 4.9 CI pipeline — commit: `ci: add backend verification pipeline` (`.github/workflows/backend.yml` runs the integration tests on real Postgres and Redis with a JUnit report; it does not repeat `quality.yml`, which already runs install, tsc, lint, unit tests, audit, build and the browser suites; `tests/unit/workflows.test.ts` enforces SHA-pinned actions, read-only token, no secrets, no `pull_request_target`; test images pinned by digest; the e2e job is not added yet because 4.7 is blocked; not yet run on GitHub: it triggers on a pull request and none is open)
- [x] 4.10 Backup and restore drill — commit: `docs(ops): add backup and restore drill with checksum script` (`scripts/db-checksum.ts`, `scripts/lib/checksum.ts`, `npm run db:checksum`, `docs/backend/BACKUP.md`; read-only, refuses a role that cannot bypass RLS, warns on empty tables, `--before` pins both sides; the logical backup and restore path was drilled locally on Postgres 17 with identical checksums; **the Neon point-in-time drill on the dev branch has not been run** (no Neon access in that session), so its row in the drill log is empty and the restore-window plan is for you to fill in)
- [x] 4.11 Production configuration checklist — commit: `docs(ops): add production configuration checklist` (`docs/backend/DEPLOY.md`: every variable per environment, then Vercel, Neon, Resend, Turnstile, R2, Upstash, cron and the first admin; kept the R2 notes as Appendix A; `tests/unit/deploy-doc.test.ts` and `tests/integration/deploy-claims.test.ts` stop it drifting from the code. **Written, not performed:** every dashboard box is open because nobody with access has done it, so the step's VERIFY (all boxes checked or N/A) is not met and cannot be by an author without those accounts. Two boxes are BLOCKED by missing code (the `/api/webhooks/resend` route is on `claude/happy-volta-07g7qm`, and no page renders the Turnstile widget) and three decisions are open: D1 Preview and Turnstile test keys do not work because Vercel Preview runs with `NODE_ENV=production`, D2 a stable preview URL, D3 preview email)
- [ ] 4.12 Zero-downtime launch — **runbook written, launch not executed** (`docs/backend/LAUNCH.md`: nine steps with a `go <step>` protocol, record tables left blank, rollback by symptom, cleanup list; `tests/unit/migrations-expand-only.test.ts` makes "all migrations are additive" a checked fact; `tests/unit/launch-doc.test.ts` keeps the runbook honest. Left unticked on purpose: no production step has been run, launch is a no-go until blockers B1 to B7 in the runbook are cleared or accepted (no merge target and no CI run yet; `DEPLOY.md` dashboard boxes open; contact form not wired to `/api/inquiries`; webhook route missing; Neon restore never drilled; open decisions D1 to D3, fail-open rate limits and the `SET ROLE` escalation). Tick it when the Record of this launch table is filled in)


## Hardening (plan section 3, one setting per commit)

Paths in the plan say `src/`; this repo has none (`server/`, `env.ts`).

- [x] `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch` in `tsconfig.json` — already on before this table was applied (`chore(types): strict compiler options`); also `noImplicitReturns`, `noPropertyAccessFromIndexSignature`, `useUnknownInCatchVariables`, `verbatimModuleSyntax`
- [x] `@typescript-eslint/switch-exhaustiveness-check` — already on (`chore(lint): security and a11y lint rules`)
- [x] `@typescript-eslint/no-floating-promises` — was on, but switched off for all of `tests/unit/**`; now off only for the `node:test` files (`*.unit.ts`) — commit: `chore(strict): keep no-floating-promises on in Vitest tests`
- [x] `process.env` outside `env*.ts` — already on (`no-restricted-properties`; `server/**` re-declares it)
- [x] `dangerouslySetInnerHTML` ban — already on (`no-restricted-syntax`); `sql.raw` added, and a renamed `sql` import is banned so the first cannot be hidden — commit: `chore(strict): ban sql.raw and renamed drizzle sql imports`
- [x] `@/server/**` from Client Components — commit: `chore(strict): keep server code out of client bundles` (runtime imports of `@/server/**` except `errors.ts` and `result.ts`, `@/env`, `server-only` and the `lib/` re-exports are errors in `components/**`, `shared/**` and any `"use client"` file; type-only imports allowed; nothing needed fixing)
- [x] `no-console` in `server/**` and `app/api/**` — commit: `chore(strict): log only through the redacting logger` (16 calls moved to the logger; the logger writes through the exported `logSink`; the leak tests for Turnstile, email and the pool handler now watch it, each shown to fail when a secret is logged. `/api/rum` and `/api/csp-report` conversions are gated or sampled and were not exercised by hand)
- [x] server-only import check — commit: `chore(strict): check the server-only marker in CI` (`npm run check:server-only`, `scripts/check-server-only.mjs`, a step in `quality.yml`, `tests/unit/server-only-check.test.ts`; 13 files are exempt, each with a stated reason, and the check also follows imports from tooling that runs without the server-only context, which caught a real mistake while it was being written)
