# BACKEND_PLAN.md — Savriol Production Backend: A-to-Z Execution Blueprint

> Target: Next.js 16 (App Router) · React 19 · TypeScript strict · PostgreSQL with real Row-Level Security · Drizzle ORM · Upstash · Resend · Cloudflare Turnstile/R2 · Pino · Vitest · Playwright.
> Written 2026-12-14 for execution **one sub-step at a time** inside Claude Code. Every sub-step is a self-contained prompt: **Goal → Exact Tasks → Constraints & Guardrails → Verification Command & Done Criteria**. Every phase ends in a **Gate**.

## How to use this file

1. Paste **Section 1** into `CLAUDE.md` (or the first message of a Claude Code session).
2. Paste **one** sub-step block at a time (`0.1`, `0.2`, … `4.5`). Do not batch.
3. Do not start the next sub-step until Claude Code has printed `Sub-step X.Y complete — ready for next step.` and the commit exists.
4. Run each Gate yourself before starting the next phase.

## Binding to the repository (read before 0.1)

No repository files were attached to this prompt, so nothing below assumes what already exists. **Sub-step 0.1 audits the live repo** and records, in `docs/BACKEND_AUDIT.md`, a `PATHS` table that every later step obeys:

| Token used in this plan | Default | If the repo has no `src/` folder |
|---|---|---|
| `SRC` | `src/` | empty string (`server/`, `env.ts`, `proxy.ts` at the repo root) |
| `@/` import alias | `./src/*` | `./*` |
| App routes | `SRC + app/` | `app/` |

Wherever this plan writes `src/server/...`, read `SRC + server/...`. Where the repo already contains a file this plan creates, 0.1 records **keep / replace / merge** for it and later steps follow that decision. **If the repo contradicts a step, stop and report; do not improvise.**

## Verify-before-writing table (2026 API accuracy)

Option names below are the ones this plan relies on. Each is **version-dependent**; the sub-step that uses it says `Verify:` and tells Claude Code to confirm the symbol in the installed package's `.d.ts` or docs, and to **stop and report** if it differs. Pin exact versions at install time (`npm view <pkg> version`, then `npm install -E`), and record them in `docs/BACKEND_AUDIT.md`.

| Area | What this plan relies on | Used in |
|---|---|---|
| Next.js 16 | `await cookies()`, `await headers()`, `await params`, `await searchParams`; `proxy.ts` (Node runtime) replaces `middleware.ts`; `cacheComponents: true`; `'use cache'`, `cacheTag()`, `cacheLife()`; `updateTag(tag)` (Server Actions only, read-your-writes); `revalidateTag(tag, 'max')` (Route Handlers, webhooks); `after()` from `next/server`; `instrumentation.ts` with `register()` and `onRequestError()`; `experimental.serverActions.allowedOrigins` and `bodySizeLimit` | 0.x, 2.x, 3.x |
| React 19 | `useActionState(action, initialState)`; `<form action={fn}>` progressive enhancement; `cache()` for per-request memoization | 2.2, 2.4 |
| Drizzle ORM | `pgTable(name, columns, (t) => [index(), uniqueIndex(), check()])` (array form); `pgEnum`; `.defaultRandom()`; `generatedAlwaysAsIdentity()`; `drizzle-orm/node-postgres`; `db.transaction()`; `drizzle-kit generate`, `generate --custom`, `migrate`, `check`; `drizzle-orm/node-postgres/migrator` | 1.x |
| PostgreSQL | `ENABLE` + `FORCE ROW LEVEL SECURITY`; `CREATE POLICY … TO role USING/WITH CHECK`; column-level `GRANT`; `set_config(name, value, true)` (transaction-local); SQLSTATE `42501` for both missing privilege and RLS `WITH CHECK` violation | 1.3, 4.2 |
| Argon2 | `@node-rs/argon2` `hash` / `verify`, `Algorithm.Argon2id` | 2.4 |
| Upstash | `@upstash/ratelimit` `Ratelimit.slidingWindow(n, 'window')`, `.limit(key)` → `{ success, limit, remaining, reset, reason? }`; `timeout` option | 3.1 |
| Resend | `resend.emails.send({ from, to, subject, react | html, text, tags, replyTo }, { idempotencyKey })`; webhook events `email.delivered`, `email.bounced`, `email.complained`; Svix signing headers `svix-id`, `svix-timestamp`, `svix-signature` | 2.3, 3.4 |
| Turnstile | `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` with `secret`, `response`, `remoteip`, `idempotency_key`; response `success`, `hostname`, `action`, `error-codes` | 2.2 |
| Pino | `redact: { paths, censor }`, `base`, `timestamp`; `pino` is in Next.js's default external-package list (**Verify** in `next.config` docs for the installed version) | 3.3 |

---

# Section 1 — Claude Code Session Protocol & Global Rules

Copy this block into `CLAUDE.md` (append, do not overwrite existing rules).

```markdown
## Backend execution rules (BACKEND_PLAN.md)

1. INSPECT BEFORE EDIT. Read every file you will change, and every file that imports it, before editing. Read the
   current CSP (next.config.* and proxy.ts/middleware.ts) before touching anything near headers. Never overwrite a
   working frontend file; extend it. Frozen unless a sub-step names the file: components/**, app/globals.css,
   fonts, motion/Lenis islands, sitemap.ts, robots.ts, existing CSP directives.
2. NEXT.JS 16 + REACT 19 STRICTNESS. Always `await` cookies(), headers(), params, searchParams. Server-only code
   starts with `import 'server-only'`. Never call cookies()/headers() inside a 'use cache' scope. Use updateTag()
   in Server Actions and revalidateTag(tag, 'max') in Route Handlers. Keep 'use client' islands as leaves; never
   import src/server/** from a Client Component.
3. PRODUCTION COMPLETENESS. No TODO, no stub, no `any`, no `@ts-ignore`, no mocked security check. Every error that
   reaches a client goes through toPublicError(): no stack, no SQL, no driver message, no path, no hostname.
4. SECRETS. process.env is read only in src/env.ts (and env.client.ts for NEXT_PUBLIC_*, next.config.*, scripts/**).
   Never log or return a secret, token, cookie, password, or raw email/IP.
5. SQL. Drizzle with bound parameters only. No sql.raw. Application code connects only as a non-owner role.
6. ATOMIC GIT. One conventional commit per passing sub-step (feat(backend): …, sec(rls): …, test: …, ci: …,
   docs(ops): …) and tick it in docs/BACKEND_PROGRESS.md in the SAME commit.
7. VERIFICATION LOOP. Before saying a sub-step is done run: `npx tsc --noEmit`, `npm run lint`, then the sub-step's
   exact verification command. Report the actual output. If anything fails, fix the root cause; never skip, disable,
   or loosen a test or a rule to get green. Then print exactly:
   "Sub-step X.Y complete — ready for next step."
8. STOP CONDITIONS. If the repository contradicts the step, if an API differs from this plan, or if a verification
   needs a credential you do not have: stop, say what and why, and wait. Do not invent values.
9. NO LOOPING HOOKS. Do not add .claude/hooks or a Stop hook. If one is ever added by the owner, it must exit 0
   immediately when the hook input has "stop_hook_active": true.
10. PRODUCTION SAFETY. Never run a command against production data or a production URL. Migrations run against a
    local or throwaway database in this plan; production is launched only through docs/LAUNCH_RUNBOOK.md.
```

Optional, owner-installed only. A Stop hook that cannot loop:

```bash
#!/usr/bin/env bash
# .claude/hooks/stop-typecheck.sh  (register under hooks.Stop only if you want it)
input="$(cat)"
if [ "$(printf '%s' "$input" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).stop_hook_active===true)}catch{console.log(false)}})')" = "true" ]; then
  exit 0   # already continuing because of this hook: never block twice
fi
npx tsc --noEmit >/tmp/tsc.out 2>&1 || { cat /tmp/tsc.out >&2; exit 2; }
```

---

# Section 2 — Phased A-to-Z Execution Roadmap

Design decisions fixed for the whole plan (so later steps never re-litigate them):

| Decision | Choice | Why |
|---|---|---|
| Database driver | `pg` (node-postgres) with `drizzle-orm/node-postgres` | Plain TCP: works against Neon's pooler, a CI container and a laptop with no WebSocket shim |
| Database roles | **Four separate LOGIN roles, one pool each**: `app_anonymous`, `app_authenticated`, `app_admin`, `app_worker`. No role is a member of another and **no `SET ROLE` is ever used** | A single login role that can `SET ROLE` to every privilege level lets any SQL injection escalate to admin. Separate logins make the role boundary physical |
| Per-request identity in SQL | Transaction-local `set_config('app.admin_id' / 'app.admin_role' / 'app.request_id', …, true)` | Safe under PgBouncer transaction pooling; vanishes at COMMIT/ROLLBACK |
| Authoritative authorization | The server-side DAL (`requireAdmin`) first; RLS claims are the second, independent layer | `proxy.ts` is never a security boundary |
| Sessions | Custom DB-backed sessions: random 256-bit token, SHA-256 hash stored, `__Host-` cookie in production | Smallest attack surface for a single-admin agency site |
| Environment flag | `APP_ENV` (`development` / `test` / `preview` / `production`) separate from `NODE_ENV` | `next build` and `next start` always set `NODE_ENV=production`, including on previews and in E2E; test-only switches must key off `APP_ENV` |
| Email under test | `EMAIL_TRANSPORT=dry-run` writes JSON lines to a local file; Zod rejects it when `APP_ENV=production` | No provider call in CI, impossible to enable in production |
| Rate-limit failure policy | Login, admin API, upload presign: **fail closed (503)**. Public inquiry: **fail open to a bounded in-memory limiter** | A lead form should survive a Redis outage; a login must not |

---

## Phase 0 — Repository Audit, Clean Architecture & Environment Safety

### Sub-step 0.1 — Branch isolation and full backend/security audit

**Goal.** Create `feat/production-backend` and write `docs/BACKEND_AUDIT.md`, a factual inventory of what exists, what will be kept, merged or replaced, and the `PATHS` table that every later step uses.

**Exact Tasks.**
1. `git status --short` must be empty. If not, stop and report. Then `git switch -c feat/production-backend`.
2. Record the baseline by running, and pasting the exit code and last 15 lines of each into the audit: `npx tsc --noEmit`, `npm run lint`, `npm run build` (the build's route table with first-load JS sizes), and the test command if one exists.
3. Inventory, with the exact command used shown next to each result:
   - Layout: does `src/` exist? (`test -d src && echo src || echo flat`). Write the `PATHS` table (see "Binding to the repository").
   - Versions: `node -v`, and `next`, `react`, `react-dom`, `typescript`, `tailwindcss`, `motion`, `lenis` from `package.json`; list every dependency and devDependency.
   - Routes: `find app src/app -name 'page.tsx' -o -name 'route.ts' -o -name 'layout.tsx' 2>/dev/null | sort`. For each Route Handler, record method, auth, validation, rate limit, and what it returns on error.
   - Server Actions: `grep -rn "'use server'" app src 2>/dev/null`.
   - Interception: does `proxy.ts` or `middleware.ts` exist (root or `src/`)? What does it do, on which matcher, in which runtime?
   - Headers/CSP: copy every directive from `next.config.*` `headers()` and from `proxy.ts`/`middleware.ts` verbatim into the audit under "Current CSP (do not weaken)". Note whether it uses nonces or hashes, and whether `Report-Only` is in use.
   - Environment: `grep -rn "process\.env" --include='*.ts' --include='*.tsx' . | grep -v node_modules`; list every variable and file.
   - Existing backend code: any `db`, `auth`, `email`, `api`, `lib/server` folders; any `.env*` templates; any `drizzle`/`prisma` config.
   - Frozen frontend: `components/**`, `app/globals.css`, fonts, motion/Lenis islands, `sitemap.ts`, `robots.ts`. List them under "FROZEN (do not edit unless a sub-step names the file)".
   - Public content source: where case studies live today (e.g. `data/*.ts`), because 1.5 seeds from it.
4. Decide, per existing backend file, **keep / merge / replace** with a one-line reason. A file that is replaced must be listed with its replacement and the sub-step that does it.
5. Add a `docs/BACKEND_PROGRESS.md` with the checklist `0.1 … 4.5` (unticked) and tick `0.1`.
6. Commit: `docs(backend): audit existing backend and record layout, CSP and frozen paths`.

**Constraints & Guardrails.**
- Read-only except the two docs files. Do not install anything, change any config or touch any source file.
- Do not run any command against a remote database, a deployed URL or a third-party API.
- Quote the current CSP exactly; later steps may only add sources named in this plan.
- If `git status` is not clean, or the build is already red, stop and report the baseline rather than "fixing" it here.

**Verification Command & Done Criteria.**
```bash
git branch --show-current                      # feat/production-backend
test -s docs/BACKEND_AUDIT.md && grep -c '^## ' docs/BACKEND_AUDIT.md   # >= 8 sections
grep -q 'Current CSP (do not weaken)' docs/BACKEND_AUDIT.md && grep -q 'PATHS' docs/BACKEND_AUDIT.md && echo ok
git diff --stat HEAD~1 -- . ':!docs' | wc -l   # 0: nothing outside docs/ changed
npx tsc --noEmit && npm run lint
```
Done when: the audit has every section above, the baseline exit codes are recorded, no non-doc file changed, and the commit exists.

---

### Sub-step 0.2 — Modular server architecture and `server-only` boundaries

**Goal.** Scaffold the `server/` tree, install and pin the core dependencies, and make it a lint error for client code to import server code.

**Exact Tasks.**
1. Create these directories, each with a one-line `README.md` stating what may live there (no barrel `index.ts` files, so imports stay explicit and tree-shakeable):
   `src/server/db`, `src/server/services`, `src/server/validators`, `src/server/security`, `src/server/email`, `src/server/lib`, `src/server/storage`, `src/server/jobs`, `src/shared` (code importable by both server and client: Zod schemas for forms, types), `tests/unit`, `tests/integration`, `tests/e2e`, `scripts`, `docs`.
2. Install exact versions (`npm install -E <pkg>`), after confirming each with `npm view <pkg> version`:
   runtime: `server-only zod drizzle-orm pg @node-rs/argon2 @upstash/redis @upstash/ratelimit resend @react-email/components pino @aws-sdk/client-s3 @aws-sdk/s3-request-presigner svix otpauth`
   dev: `drizzle-kit @types/pg tsx vitest @vitest/coverage-v8 testcontainers @testcontainers/postgresql @playwright/test eslint-plugin-no-unsanitized`
   Record the resolved versions in `docs/BACKEND_AUDIT.md` under "Pinned versions". **Verify:** `npm ls --depth=0` shows no `UNMET` or `invalid`.
3. Add `server-only` as the first line (`import 'server-only';`) of every file this plan creates under `src/server/**`, **except** `src/server/lib/errors.ts` and `src/server/lib/result.ts` (client code may import their types; 0.4 explains).
4. Add `scripts/check-server-only.mjs`: walk `src/server/**/*.{ts,tsx}`, and fail with a list when a file's first code line (after comments) is not `import 'server-only'` or `import "server-only"`, unless the file is in an `EXEMPT` map in the script, where each entry carries a reason of at least 15 characters. Add the package script `"check:server-only": "node scripts/check-server-only.mjs"`.
5. ESLint (flat config, extend the existing `eslint.config.*`, do not replace it): add
   - `no-restricted-imports` with patterns `@/server/*`, `**/server/**`, `server-only`, and `@/env` for files that contain the directive `'use client'` (selector `Program:has(> ExpressionStatement[directive='use client']) > ImportDeclaration[source.value=/^@\/server|^@\/env$|server-only$/]` under `no-restricted-syntax`), and for all of `components/**` and `src/shared/**` as a plain path rule. Type-only imports (`import type`) stay allowed, and `@/server/lib/errors` and `@/server/lib/result` stay importable.
   - `no-restricted-properties` for `process.env`, off in `src/env.ts`, `src/env.client.ts`, `next.config.*`, `drizzle.config.ts`, `scripts/**`, and `tests/**`.
   - `no-restricted-syntax` banning `sql.raw(...)` calls and `import { sql as <alias> }` from `drizzle-orm`.
   - `no-console` as an error in `src/server/**` and `app/api/**` (logging is 3.3).
6. Commit: `chore(backend): scaffold server architecture, pin backend deps, enforce server-only boundaries`.

**Constraints & Guardrails.**
- Do not edit `components/**`, `app/globals.css`, existing routes or the existing CSP.
- Do not change existing dependency versions. If an install bumps a frontend dependency, revert it and report.
- Do not add a `src/server/index.ts` barrel.
- Do not turn on rules that fail on existing untouched code: run `npm run lint` first, and scope new rules so existing files stay green; list any scoping in the audit.

**Verification Command & Done Criteria.**
```bash
npm ls --depth=0 | grep -Ei 'UNMET|invalid' ; test $? -eq 1 && echo "deps ok"
npm run check:server-only
# planted violations must FAIL lint (then delete the plants):
printf '"use client";\nimport { x } from "@/server/db";\nexport const a = x;\n' > app/zz-bad.tsx
printf 'export const q = sql.raw("select 1");\n' > src/server/lib/zz-raw.ts
npx eslint app/zz-bad.tsx src/server/lib/zz-raw.ts; echo "exit=$?"     # exit=1, both reported
rm -f app/zz-bad.tsx src/server/lib/zz-raw.ts
npx tsc --noEmit && npm run lint && npm run build
```
Done when: every directory exists, versions are pinned and recorded, both planted violations were reported by ESLint, the check script passes, and `build` is unchanged from the 0.1 baseline.

---

### Sub-step 0.3 — Runtime-validated environment schema

**Goal.** One Zod-validated source of configuration that separates server secrets from `NEXT_PUBLIC_*`, fails fast on bad production config, and makes test-only switches impossible in production.

**Exact Tasks.**
1. Create `src/env.ts` (starts with `import 'server-only'`). Nothing is parsed at import time; `getEnv()` parses once and memoizes. The error lists **key names only**, never values.

```ts
import 'server-only';
import { z } from 'zod';

const appEnv = z.enum(['development', 'test', 'preview', 'production']);
const secret = z.string().min(32, 'must be at least 32 characters');
const httpUrl = z.url({ protocol: /^https?$/ });
const csv = z.string().transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean));

const serverSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_ENV: appEnv.default('development'),
    APP_URL: httpUrl,
    /** Extra origins allowed for state-changing requests (previews), comma separated. */
    ALLOWED_ORIGINS: csv.default([]),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

    // One pooled connection string per runtime role (see 1.1 and 1.3). Never the owner.
    DATABASE_URL_ANON: z.url(),
    DATABASE_URL_AUTH: z.url(),
    DATABASE_URL_ADMIN: z.url(),
    DATABASE_URL_WORKER: z.url(),
    /** Owner, unpooled. Migrations and seed only. Must be absent from the production runtime. */
    DATABASE_URL_UNPOOLED: z.url().optional(),

    ADMIN_SESSION_SECRET: secret, // pepper for CSRF/cookie signing helpers
    ADMIN_MFA_ENCRYPTION_KEY: z.string().regex(/^[A-Za-z0-9+/]{43}=$/, 'base64 of 32 bytes'),
    IP_HASH_PEPPER: secret,
    CRON_SECRET: secret,
    HEALTHCHECK_SECRET: secret,

    UPSTASH_REDIS_REST_URL: httpUrl,
    UPSTASH_REDIS_REST_TOKEN: z.string().min(20),

    RESEND_API_KEY: z.string().startsWith('re_'),
    RESEND_WEBHOOK_SECRET: z.string().startsWith('whsec_'),
    EMAIL_FROM: z.string().min(3).max(254),
    FOUNDER_NOTIFY_EMAIL: z.email(),
    /** 'dry-run' appends JSON lines to .test-emails/outbox.jsonl. Rejected when APP_ENV=production. */
    EMAIL_TRANSPORT: z.enum(['resend', 'dry-run']).default('resend'),

    TURNSTILE_SECRET_KEY: z.string().min(10),
    /** Accept Cloudflare's published test secrets. Rejected when APP_ENV=production. */
    TURNSTILE_ALLOW_TEST_KEYS: z.enum(['0', '1']).default('0'),

    R2_ACCOUNT_ID: z.string().min(1),
    R2_ACCESS_KEY_ID: z.string().min(1),
    R2_SECRET_ACCESS_KEY: z.string().min(1),
    R2_BUCKET: z.string().min(1),
    R2_PUBLIC_BASE_URL: httpUrl,

    SENTRY_DSN: z.url().optional(),
  })
  .superRefine((e, ctx) => {
    const prod = e.APP_ENV === 'production';
    const add = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (prod && e.EMAIL_TRANSPORT === 'dry-run') add('EMAIL_TRANSPORT', 'dry-run is not allowed in production');
    if (prod && e.TURNSTILE_ALLOW_TEST_KEYS === '1') add('TURNSTILE_ALLOW_TEST_KEYS', 'not allowed in production');
    if (prod && /^[123]x0+AA$/.test(e.TURNSTILE_SECRET_KEY)) add('TURNSTILE_SECRET_KEY', 'a Cloudflare test secret is set in production');
    if (prod && e.DATABASE_URL_UNPOOLED) add('DATABASE_URL_UNPOOLED', 'the owner connection must not exist in the production runtime');
    if (prod && !e.APP_URL.startsWith('https://')) add('APP_URL', 'must be https in production');
    if (prod && e.NODE_ENV !== 'production') add('NODE_ENV', 'must be production when APP_ENV=production');
    const urls = [e.DATABASE_URL_ANON, e.DATABASE_URL_AUTH, e.DATABASE_URL_ADMIN, e.DATABASE_URL_WORKER];
    if (new Set(urls.map((u) => new URL(u).username)).size !== urls.length) {
      add('DATABASE_URL_ANON', 'each runtime role needs its own login (distinct usernames)');
    }
  });

export type Env = z.infer<typeof serverSchema>;
let memo: Env | undefined;

export function getEnv(): Env {
  if (memo) return memo;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const keys = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? '(root)')))];
    throw new Error(`Invalid environment configuration. Fix these variables: ${keys.join(', ')}`);
  }
  memo = parsed.data;
  return memo;
}
```
   **Verify:** the installed Zod's API (`z.url`, `z.email`, `superRefine` issue shape). If it differs, adapt and note it in the audit.
2. Create `src/env.client.ts` (no `server-only`; only `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `NEXT_PUBLIC_APP_URL`, each read as a literal `process.env.NEXT_PUBLIC_X` so Next can inline it) with `getClientEnv()`.
3. Create `scripts/check-env.ts` (run with `tsx`) that loads `.env.local` if present, calls `getEnv()` and `getClientEnv()`, prints `env ok` or the offending key names, and exits 1 on failure. Add `"check:env"` and make `"build"` run it first (`npm run check:env && next build`) **only if** the audit shows the existing build script can take it without changing behavior; otherwise add it as a separate CI step.
4. Create `.env.example`: every key above, grouped by provider, each preceded by a comment saying where to get it, the minimum format, and whether it is `secret`, `public`, or `config`. Use obviously fake example values. Include the Cloudflare test keys with the comment `LOCAL/CI ONLY, rejected in production`. Add `.env*` (except `.env.example`) to `.gitignore` if not present.
5. Replace each `process.env.X` read found by the 0.1 audit with `getEnv().X`, except in the allowed files. Do not change behavior.
6. Commit: `feat(backend): add runtime-validated environment schema and .env.example`.

**Constraints & Guardrails.**
- `process.env` appears only in the allowed files; lint enforces it.
- No secret has a default. Only non-secret switches have defaults.
- `DATABASE_URL_UNPOOLED` must never be read by `getEnv()` consumers outside scripts; scripts use their own small reader (`scripts/owner-url.ts`) added in 1.4.
- Do not print values in any error or log.

**Verification Command & Done Criteria.**
```bash
cp .env.example /tmp/env.test && npx tsx --env-file=/tmp/env.test scripts/check-env.ts    # "env ok" with fake values
env -i PATH="$PATH" npx tsx scripts/check-env.ts; echo "exit=$?"                          # exit=1, key names only, no values
APP_ENV=production EMAIL_TRANSPORT=dry-run npx tsx --env-file=/tmp/env.test scripts/check-env.ts 2>&1 | grep -c 'EMAIL_TRANSPORT'   # 1
APP_ENV=production TURNSTILE_ALLOW_TEST_KEYS=1 npx tsx --env-file=/tmp/env.test scripts/check-env.ts 2>&1 | grep -c 'TURNSTILE_ALLOW_TEST_KEYS' # 1
grep -rn "process\.env" src app --include='*.ts' --include='*.tsx' | grep -v 'src/env' | wc -l     # 0
npx tsc --noEmit && npm run lint && npm run build
```
Done when: the three negative cases fail with key names only, the grep count is 0, and the build still matches the baseline.

---

### Sub-step 0.4 — Standardized error envelope and safe HTTP mapper

**Goal.** A typed error model and result type so nothing but a code and a deliberately written message ever reaches a client.

**Exact Tasks.**
1. Create `src/server/lib/errors.ts` (no `server-only`: it holds no secrets, and client code may import its types and the code list).

```ts
export const ERROR_CODES = [
  'VALIDATION_ERROR', 'UNAUTHORIZED', 'FORBIDDEN', 'RATE_LIMITED',
  'CONFLICT', 'NOT_FOUND', 'EXTERNAL_SERVICE_ERROR', 'INTERNAL_ERROR',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Field name to a message written for visitors. Safe to show. */
export type FieldErrors = Readonly<Record<string, string>>;

export const HTTP_STATUS: Readonly<Record<ErrorCode, number>> = {
  VALIDATION_ERROR: 422,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  RATE_LIMITED: 429,
  CONFLICT: 409,
  NOT_FOUND: 404,
  EXTERNAL_SERVICE_ERROR: 502,
  INTERNAL_ERROR: 500,
};

const PUBLIC_MESSAGE: Readonly<Record<ErrorCode, string>> = {
  VALIDATION_ERROR: 'Some fields need attention.',
  UNAUTHORIZED: 'Sign in to continue.',
  FORBIDDEN: 'You do not have access to this.',
  RATE_LIMITED: 'Too many requests. Try again shortly.',
  CONFLICT: 'That conflicts with the current state. Reload and try again.',
  NOT_FOUND: 'That could not be found.',
  EXTERNAL_SERVICE_ERROR: 'A service we depend on is unavailable. Try again shortly.',
  INTERNAL_ERROR: 'Something went wrong.',
};

export interface AppErrorOptions {
  publicMessage?: string;
  fields?: FieldErrors;
  cause?: unknown;
  /** Seconds. Becomes the Retry-After header. */
  retryAfterSeconds?: number;
  /** Only 502 or 503 for EXTERNAL_SERVICE_ERROR (503 = fail-closed dependency). */
  status?: 502 | 503;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly publicMessage: string;
  readonly fields?: FieldErrors;
  readonly retryAfterSeconds?: number;
  constructor(code: ErrorCode, options: AppErrorOptions = {}) {
    const publicMessage = options.publicMessage ?? PUBLIC_MESSAGE[code];
    super(publicMessage, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.status = code === 'EXTERNAL_SERVICE_ERROR' && options.status ? options.status : HTTP_STATUS[code];
    this.publicMessage = publicMessage;
    if (options.fields) this.fields = options.fields;
    if (options.retryAfterSeconds !== undefined) this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export interface PublicError {
  code: ErrorCode;
  message: string;
  fields?: FieldErrors;
}

/** The only shape an error may take on its way out. Anything that is not an AppError becomes INTERNAL_ERROR. */
export function toPublicError(error: unknown): PublicError {
  if (error instanceof AppError) {
    return error.fields
      ? { code: error.code, message: error.publicMessage, fields: error.fields }
      : { code: error.code, message: error.publicMessage };
  }
  return { code: 'INTERNAL_ERROR', message: PUBLIC_MESSAGE.INTERNAL_ERROR };
}

export function statusOf(error: unknown): number {
  return error instanceof AppError ? error.status : HTTP_STATUS.INTERNAL_ERROR;
}
```
2. Create `src/server/lib/result.ts` (no `server-only`):

```ts
import { type PublicError, toPublicError, statusOf, AppError } from './errors';

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: PublicError; retryAfterSeconds?: number };

export const ok = <T,>(data: T): ActionResult<T> => ({ ok: true, data });

export function fail(error: unknown): ActionResult<never> {
  const retry = error instanceof AppError ? error.retryAfterSeconds : undefined;
  return retry === undefined
    ? { ok: false, error: toPublicError(error) }
    : { ok: false, error: toPublicError(error), retryAfterSeconds: retry };
}

const FIXED = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } as const;

/** JSON error response for Route Handlers. Fixed headers always win over `init.headers`. */
export function jsonError(error: unknown, requestId?: string): Response {
  const headers = new Headers();
  if (requestId) headers.set('x-request-id', requestId);
  if (error instanceof AppError && error.retryAfterSeconds !== undefined) {
    headers.set('Retry-After', String(Math.max(1, Math.ceil(error.retryAfterSeconds))));
  }
  for (const [k, v] of Object.entries(FIXED)) headers.set(k, v);
  return Response.json({ error: toPublicError(error) }, { status: statusOf(error), headers });
}

export function jsonOk<T>(data: T, status = 200, requestId?: string): Response {
  const headers = new Headers(FIXED);
  if (requestId) headers.set('x-request-id', requestId);
  return Response.json({ data }, { status, headers });
}
```
3. Create `tests/unit/errors.test.ts` (Vitest) asserting: the status map for **every** code; `toPublicError` of `new Error('relation "admin_users" does not exist at 10.0.0.5')`, a string, `null`, and an object returns exactly `{ code: 'INTERNAL_ERROR', message: 'Something went wrong.' }` and its JSON contains none of `admin_users`, `10.0.0.5`; an `AppError` with a `cause` never exposes the cause; `EXTERNAL_SERVICE_ERROR` with `status: 503` maps to 503 and any other code ignores `status`; `jsonError` sets `Cache-Control: no-store` and `Retry-After` only when present; `ok`/`fail` round-trip.
4. Add `vitest.config.ts` with a `unit` project (`tests/unit/**/*.test.ts`, environment `node`, alias `@` and a `server-only` stub) and the package scripts `"test:unit": "vitest run --project unit"`.
5. Commit: `feat(backend): add typed error envelope, safe public mapper and result helpers`.

**Constraints & Guardrails.**
- Never put `error.message`, `error.stack`, an SQLSTATE, a hostname or a path into a `PublicError`. `cause` stays server-side for logs (3.3).
- Do not add an error code beyond the eight listed. A new situation maps to one of them.
- `errors.ts` and `result.ts` import nothing server-only, so they stay client-importable.

**Verification Command & Done Criteria.**
```bash
npm run test:unit                                  # all pass, errors.test.ts included
npx vitest run --project unit --coverage --coverage.include='src/server/lib/**'   # >= 95% lines for errors.ts and result.ts
grep -n "stack\|\.message" src/server/lib/result.ts | grep -v publicMessage ; test $? -eq 1 && echo "no raw message path"
npx tsc --noEmit && npm run lint && npm run build
```
Done when: every code's status is asserted, the leak cases pass, coverage meets the bar, and no raw `message`/`stack` reaches the response code.

---

### Gate 0 — Quality checkpoint

**Automated gate commands.**
```bash
git branch --show-current                                   # feat/production-backend
npx tsc --noEmit && npm run lint && npm run build
npm run check:server-only && npm run check:env              # check:env with the fake .env.example values
npm run test:unit
git diff --stat main -- components app/globals.css | tail -1   # nothing: frozen paths untouched (adjust base branch)
```

**Manual human verification checklist.**
- [ ] `docs/BACKEND_AUDIT.md` quotes the current CSP verbatim and lists the frozen paths.
- [ ] Open the site locally: home, a case study page and the 404 page look and behave exactly as before (animations, smooth scroll, theme).
- [ ] `.env.example` contains no real value; `git log -p -- .env.example | grep -iE 're_[A-Za-z0-9]{10}|whsec_[A-Za-z0-9]{10}'` finds nothing.
- [ ] You agree with the **design decisions table** at the top of Section 2 (four LOGIN roles, no `SET ROLE`; `APP_ENV`; dry-run email) before Phase 1 builds on it.
- [ ] `docs/BACKEND_PROGRESS.md` shows 0.1–0.4 ticked.

---

## Phase 1 — PostgreSQL Schema, Deterministic Migrations & Real Row-Level Security

### Sub-step 1.1 — Database connection pooling and Drizzle setup

**Goal.** One pool per database role (no role switching), a transaction helper that sets request claims transaction-locally, and a Drizzle config that migrates with the owner connection only.

**Exact Tasks.**
1. Create `drizzle.config.ts` (repo root; it is a tooling file and may read the environment directly):

```ts
import { defineConfig } from 'drizzle-kit';

const url = process.env.DATABASE_URL_UNPOOLED;
if (!url) throw new Error('DATABASE_URL_UNPOOLED (owner, unpooled) is required for drizzle-kit');
const host = new URL(url).hostname;
if (/-pooler(\.|$)/.test(host)) throw new Error('drizzle-kit needs the UNPOOLED host, not the -pooler host');
if (/^app_/.test(decodeURIComponent(new URL(url).username))) throw new Error('drizzle-kit must connect as the owner, not an app_* role');

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/server/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
```
2. Create `src/server/db/index.ts`:

```ts
import 'server-only';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getEnv } from '@/env';
import * as schema from './schema';

export type DbRole = 'anonymous' | 'authenticated' | 'admin' | 'worker';
export type Db = NodePgDatabase<typeof schema>;
export type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface DbContext {
  requestId?: string | undefined;
  /** Set for app_admin transactions; read by RLS policies as current_setting('app.admin_id'). */
  adminId?: string | undefined;
  /** 'owner' | 'editor'; read by RLS policies as current_setting('app.admin_role'). */
  adminRole?: 'owner' | 'editor' | undefined;
}

const URL_KEY = {
  anonymous: 'DATABASE_URL_ANON',
  authenticated: 'DATABASE_URL_AUTH',
  admin: 'DATABASE_URL_ADMIN',
  worker: 'DATABASE_URL_WORKER',
} as const satisfies Record<DbRole, keyof ReturnType<typeof getEnv>>;

// Pools live on globalThis so a dev hot reload does not open a second set.
const store = globalThis as unknown as { __savriolDb?: Partial<Record<DbRole, { pool: Pool; db: Db }>> };

function connection(role: DbRole): { pool: Pool; db: Db } {
  const all = (store.__savriolDb ??= {});
  const existing = all[role];
  if (existing) return existing;
  const pool = new Pool({
    connectionString: getEnv()[URL_KEY[role]],
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 3_000,
    query_timeout: 8_000, // client-side ceiling; the server-side one is set per transaction below
    application_name: `savriol-${role}`,
  });
  // An idle connection can be dropped by the pooler at any time. Without a listener the process would crash.
  pool.on('error', () => undefined);
  return (all[role] = { pool, db: drizzle(pool, { schema }) });
}

/**
 * Runs `fn` in a transaction on the pool of `role`.
 *
 * - There is no SET ROLE: each role is its own login, so a query can never be more privileged than its pool.
 * - Claims and timeouts use set_config(..., true): transaction-local, safe under PgBouncer transaction pooling,
 *   gone at COMMIT/ROLLBACK. No startup parameters (a pooler may reject them) and no session state.
 * - Do not call the network (email, fetch) inside `fn`, and do not nest withDbRole: a second transaction takes a
 *   second connection from a pool of five.
 */
export async function withDbRole<T>(role: DbRole, ctx: DbContext, fn: (tx: DbTx) => Promise<T>): Promise<T> {
  const { db } = connection(role);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select
      set_config('statement_timeout', '5000', true),
      set_config('idle_in_transaction_session_timeout', '10000', true),
      set_config('app.request_id', ${ctx.requestId ?? ''}, true),
      set_config('app.admin_id', ${ctx.adminId ?? ''}, true),
      set_config('app.admin_role', ${ctx.adminRole ?? ''}, true)`);
    return fn(tx);
  });
}

/** Liveness of the anonymous pool for the health probe: `select 1`, no table access. */
export async function pingDatabase(): Promise<void> {
  await connection('anonymous').pool.query('select 1');
}

/** Closes every pool (tests, scripts). */
export async function closeDatabase(): Promise<void> {
  const all = store.__savriolDb ?? {};
  await Promise.allSettled(Object.values(all).map((c) => c?.pool.end()));
  store.__savriolDb = {};
}
```
3. Add an ESLint `no-restricted-imports` rule: only `src/server/db/**` and `tests/**` may import `pg`, and only `src/server/db/index.ts` may import `drizzle-orm/node-postgres`. Application code uses `withDbRole`.
4. Add package scripts: `"db:generate": "drizzle-kit generate"`, `"db:migrate": "tsx scripts/db-migrate.ts"`, `"db:check": "drizzle-kit check"` (the migrate script itself is 1.4).
5. Add `docker-compose.test.yml` with `postgres:17-alpine` (user `postgres`, db `savriol`, port 54329) for local runs; pin the image by digest in 4.1.
6. Commit: `feat(backend): add per-role connection pools and transaction helper`.

**Constraints & Guardrails.**
- Never create a pool from the owner URL in application code. Never export a raw `Pool`.
- No `SET ROLE`, no `SET` (session-level) statements, no `options=-c …` startup parameters.
- Do not import `src/server/db` from any Client Component (lint enforces).
- **Verify:** `Pool` option names (`query_timeout`, `application_name`) in the installed `@types/pg`; and that `db.transaction` callback type matches `DbTx`. Report differences.

**Verification Command & Done Criteria.**
```bash
docker compose -f docker-compose.test.yml up -d --wait
export DATABASE_URL_UNPOOLED=postgres://postgres:postgres@localhost:54329/savriol
npx tsc --noEmit && npm run lint
npx tsx -e "import('./drizzle.config.ts').then(()=>console.log('config ok'))"
DATABASE_URL_UNPOOLED=postgres://postgres:x@h-pooler.example/db npx tsx -e "import('./drizzle.config.ts')" 2>&1 | grep -c "UNPOOLED host"   # 1
DATABASE_URL_UNPOOLED=postgres://app_anonymous:x@h/db npx tsx -e "import('./drizzle.config.ts')" 2>&1 | grep -c "owner"                # 1
grep -rn "SET ROLE\|set role\|set_config('role'" src | wc -l    # 0
```
Done when: the config rejects a pooled host and an `app_*` user, the grep is 0, and tsc/lint are green. (Role-level behavior is proven in 1.3 and 4.2.)

---

### Sub-step 1.2 — Complete relational schema

**Goal.** `src/server/db/schema.ts` defines all six tables with enums, indexes, check constraints and foreign keys, and the first migration is generated from it.

**Exact Tasks.**
1. Create `src/server/db/schema.ts`. No `server-only` (drizzle-kit and the seed run under plain `tsx`; the file imports nothing secret). Use the array form for table extras.

```ts
import { sql } from 'drizzle-orm';
import {
  bigint, boolean, char, check, index, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, integer,
} from 'drizzle-orm/pg-core';

export const inquiryStatus = pgEnum('inquiry_status', ['new', 'reviewing', 'qualified', 'proposal_sent', 'won', 'archived']);
export const budgetTier = pgEnum('budget_tier', ['under_10k', '10k_25k', '25k_100k', '100k_plus', 'undisclosed']);
export const serviceInterest = pgEnum('service_interest', ['web_engineering', 'mcp_ai', 'edge_performance', 'security_audit', 'other']);
export const projectStatus = pgEnum('project_status', ['draft', 'published', 'archived']);
export const adminRole = pgEnum('admin_role', ['owner', 'editor']);
export const actorType = pgEnum('actor_type', ['public', 'admin', 'system', 'webhook']);

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow();

export const inquiries = pgTable(
  'inquiries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    referenceCode: text('reference_code').notNull(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    company: text('company'),
    budgetTier: budgetTier('budget_tier').notNull().default('undisclosed'),
    serviceInterest: serviceInterest('service_interest').notNull(),
    projectBrief: text('project_brief').notNull(),
    status: inquiryStatus('status').notNull().default('new'),
    /** Small bag of non-personal context (track, referrer path, utm). Never the message or the IP. */
    sourceMetadata: jsonb('source_metadata').$type<Record<string, string | number | boolean | null>>().notNull().default(sql`'{}'::jsonb`),
    /** HMAC-SHA-256(IP, IP_HASH_PEPPER), hex. Never the address. */
    ipHash: char('ip_hash', { length: 64 }),
    /** Coarse family only ("Chrome", "Safari"), never the full header: it is a fingerprint. */
    userAgent: text('user_agent'),
    internalNotes: text('internal_notes'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('inquiries_reference_code_uq').on(t.referenceCode),
    index('inquiries_status_created_idx').on(t.status, t.createdAt.desc(), t.id.desc()),
    index('inquiries_created_idx').on(t.createdAt.desc(), t.id.desc()),
    check('inquiries_email_check', sql`${t.email} = lower(${t.email}) and length(${t.email}) between 3 and 254 and position('@' in ${t.email}) > 1`),
    check('inquiries_name_check', sql`length(${t.fullName}) between 1 and 120`),
    check('inquiries_brief_check', sql`length(${t.projectBrief}) between 20 and 5000`),
    check('inquiries_company_check', sql`${t.company} is null or length(${t.company}) <= 120`),
    check('inquiries_reference_check', sql`${t.referenceCode} ~ '^SV-[0-9A-HJKMNP-TV-Z]{8}$'`),
    check('inquiries_source_metadata_check', sql`jsonb_typeof(${t.sourceMetadata}) = 'object' and pg_column_size(${t.sourceMetadata}) <= 2048`),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    clientName: text('client_name'),
    summary: text('summary').notNull(),
    challenge: text('challenge'),
    solution: text('solution'),
    outcomes: jsonb('outcomes').$type<{ metric: string; before: string; after: string; method: string }[]>().notNull().default(sql`'[]'::jsonb`),
    techStack: text('tech_stack').array().notNull().default(sql`'{}'::text[]`),
    coverImageUrl: text('cover_image_url'),
    galleryUrls: text('gallery_urls').array().notNull().default(sql`'{}'::text[]`),
    featured: boolean('featured').notNull().default(false),
    status: projectStatus('status').notNull().default('draft'),
    publishedAt: ts('published_at'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('projects_slug_uq').on(t.slug),
    index('projects_published_order_idx').on(t.sortOrder, t.id).where(sql`${t.status} = 'published'`),
    check('projects_slug_check', sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(${t.slug}) <= 80`),
    check('projects_title_check', sql`length(${t.title}) between 1 and 160`),
    check('projects_published_at_check', sql`${t.status} <> 'published' or ${t.publishedAt} is not null`),
    check('projects_outcomes_check', sql`jsonb_typeof(${t.outcomes}) = 'array'`),
    check('projects_urls_check', sql`(${t.coverImageUrl} is null or ${t.coverImageUrl} ~ '^https://[^[:space:]]+$')`),
  ],
);

export const adminUsers = pgTable(
  'admin_users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    fullName: text('full_name').notNull(),
    role: adminRole('role').notNull().default('editor'),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    /** AES-256-GCM ciphertext (base64: iv.tag.ciphertext) of the TOTP secret. Null until enrolled. */
    mfaSecretEncrypted: text('mfa_secret_encrypted'),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: ts('last_login_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('admin_users_email_uq').on(t.email),
    check('admin_users_email_check', sql`${t.email} = lower(${t.email}) and length(${t.email}) <= 254`),
    check('admin_users_mfa_check', sql`not ${t.mfaEnabled} or ${t.mfaSecretEncrypted} is not null`),
  ],
);

export const adminSessions = pgTable(
  'admin_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => adminUsers.id, { onDelete: 'cascade' }),
    /** SHA-256 of the cookie token, hex. The token itself is never stored. */
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    ipHash: char('ip_hash', { length: 64 }),
    userAgent: text('user_agent'),
    /** Idle expiry: pushed forward on use (sliding). */
    expiresAt: ts('expires_at').notNull(),
    /** Hard ceiling: never extended. */
    absoluteExpiresAt: ts('absolute_expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('admin_sessions_token_hash_uq').on(t.tokenHash),
    index('admin_sessions_user_idx').on(t.userId),
    index('admin_sessions_active_idx').on(t.expiresAt).where(sql`${t.revokedAt} is null`),
    check('admin_sessions_expiry_check', sql`${t.expiresAt} <= ${t.absoluteExpiresAt}`),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    actorType: actorType('actor_type').notNull(),
    actorId: text('actor_id'),
    action: text('action').notNull(),
    resourceType: text('resource_type'),
    resourceId: text('resource_id'),
    /** Ids, versions, field names and counts only. Never personal data, secrets or free text. */
    metadata: jsonb('metadata').$type<Record<string, string | number | boolean | null>>().notNull().default(sql`'{}'::jsonb`),
    ipHash: char('ip_hash', { length: 64 }),
    requestId: text('request_id'),
    createdAt: createdAt(),
  },
  (t) => [
    index('audit_logs_created_idx').on(t.createdAt.desc()),
    index('audit_logs_resource_idx').on(t.resourceType, t.resourceId),
    check('audit_logs_action_check', sql`${t.action} ~ '^[a-z0-9_.:-]{1,80}$'`),
    check('audit_logs_metadata_check', sql`jsonb_typeof(${t.metadata}) = 'object' and pg_column_size(${t.metadata}) <= 2048`),
  ],
);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    /** 'public:inquiry' (app_anonymous) or 'admin:<action>' (app_admin). */
    scope: text('scope').notNull(),
    key: text('key').notNull(),
    /** SHA-256 of the canonical request body: a reused key with a different body is a CONFLICT. */
    requestHash: char('request_hash', { length: 64 }).notNull(),
    state: text('state').notNull().default('in_progress'),
    responseSnapshot: jsonb('response_snapshot'),
    statusCode: integer('status_code'),
    expiresAt: ts('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.scope, t.key], name: 'idempotency_keys_pk' }),
    index('idempotency_keys_expires_idx').on(t.expiresAt),
    check('idempotency_keys_state_check', sql`${t.state} in ('in_progress', 'completed')`),
    check('idempotency_keys_scope_check', sql`${t.scope} ~ '^(public|admin):[a-z0-9_.-]{1,60}$'`),
    check('idempotency_keys_key_check', sql`${t.key} ~ '^[A-Za-z0-9_-]{16,64}$'`),
  ],
);
```
   Deviations from the brief, on purpose: `idempotency_keys` has a **composite primary key** `(scope, key)` so two scopes cannot collide, plus `request_hash`/`state` so a replay with a different body is detectable; `admin_sessions` has `absolute_expires_at`; `user_agent` holds a coarse family, and `ip_hash` is a keyed hash. Later steps add three tables by **additive** migrations: email-status columns on `inquiries` (2.3), `media_assets` (2.6), `webhook_events` (3.4).
2. `npm run db:generate -- --name init` and read the generated `drizzle/0000_init.sql` in full. Confirm it has every table, enum, index, the partial indexes, and every `CHECK`. Do not hand-edit generated SQL; change the schema and regenerate.
3. Commit: `feat(db): add inquiries, projects, admin, audit and idempotency schema`.

**Constraints & Guardrails.**
- No `any`, no `serial`; identifiers are `uuid` or `bigint identity`.
- Every string has a length bound (a `CHECK` or an enum). Free text columns that hold visitor input have both a floor and a ceiling.
- Do not add Row-Level Security here; 1.3 does it in a custom migration.
- **Verify:** the array-form third argument, `t.createdAt.desc()` in an index, `.where()` on an index, and `generatedAlwaysAsIdentity()` against the installed drizzle-orm. Report differences and adapt rather than hand-writing SQL.

**Verification Command & Done Criteria.**
```bash
npm run db:generate -- --name init && ls drizzle | head
grep -c "CREATE TABLE" drizzle/0000_init.sql                 # 6
grep -c "CHECK" drizzle/0000_init.sql                        # >= 20
npm run db:check                                             # "Everything's fine"
psql "$DATABASE_URL_UNPOOLED" -c "create database scratch" && DATABASE_URL_UNPOOLED="${DATABASE_URL_UNPOOLED%/*}/scratch" npx tsx -e "
  import('pg').then(async ({default: pg}) => { const c = new pg.Client({connectionString: process.env.DATABASE_URL_UNPOOLED}); await c.connect();
  const fs = await import('node:fs'); await c.query(fs.readFileSync('drizzle/0000_init.sql','utf8').replaceAll('--> statement-breakpoint','')); console.log('applies cleanly'); await c.end(); })"
npx tsc --noEmit && npm run lint
```
Done when: the migration applies to an empty scratch database with no error, all six tables and their constraints exist, and `db:check` passes.

---

### Sub-step 1.3 — Database roles and strict Row-Level Security

**Goal.** Four non-owner LOGIN roles, default-deny RLS with `FORCE` on every table, least-privilege grants and policies, and an append-only `audit_logs`, all deterministic and verified.

**Exact Tasks.**
1. Create `scripts/db-provision-roles.ts` (run with `tsx` as the **owner**, once per database, **before** migrations; idempotent). It reads `DATABASE_URL_UNPOOLED` and four passwords from `PROVISION_PW_ANON`, `PROVISION_PW_AUTH`, `PROVISION_PW_ADMIN`, `PROVISION_PW_WORKER` (each at least 24 characters; never logged). For each role it creates or alters:
   `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT CONNECTION LIMIT 20`, with the password set through a server-side `format('%L', $1)` executed by `DO`/`EXECUTE` (so the password is a bound parameter, never string-concatenated in JavaScript). It then `GRANT CONNECT ON DATABASE <db> TO` each role, and `REVOKE ALL ON DATABASE <db> FROM PUBLIC`. It must refuse to run when the connected role is not the database owner. On Neon, create the same four roles in the console instead and skip the script; the migration's guard (below) checks they exist.
2. Generate an empty custom migration: `npx drizzle-kit generate --custom --name roles_rls`. Fill `drizzle/0001_roles_rls.sql` with the following, in this order. Keep it as plain SQL so a reviewer can read it.

```sql
-- 0001_roles_rls.sql
-- Guard: the roles must already exist. Never skip silently: a missing role means missing policies.
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['app_anonymous','app_authenticated','app_admin','app_worker'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      RAISE EXCEPTION 'role % does not exist: provision roles before migrating', r;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN
      RAISE EXCEPTION 'role % is over-privileged', r;
    END IF;
    IF pg_has_role(r, 'pg_read_all_data', 'member') OR pg_has_role(r, 'pg_write_all_data', 'member') THEN
      RAISE EXCEPTION 'role % must not be a member of pg_read_all_data or pg_write_all_data', r;
    END IF;
  END LOOP;
END $$;--> statement-breakpoint

REVOKE ALL ON SCHEMA public FROM PUBLIC;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO app_anonymous, app_authenticated, app_admin, app_worker;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;--> statement-breakpoint

-- Claim helpers: read the transaction-local settings that withDbRole() sets. Invoker rights, fixed search_path.
CREATE OR REPLACE FUNCTION public.app_admin_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, public
AS $$ SELECT nullif(current_setting('app.admin_id', true), '')::uuid $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.app_admin_role() RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public
AS $$ SELECT nullif(current_setting('app.admin_role', true), '') $$;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.app_admin_id(), public.app_admin_role() TO app_authenticated, app_admin, app_worker;--> statement-breakpoint

-- Default deny, owner included.
ALTER TABLE inquiries ENABLE ROW LEVEL SECURITY;           ALTER TABLE inquiries FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;            ALTER TABLE projects FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;         ALTER TABLE admin_users FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE admin_sessions ENABLE ROW LEVEL SECURITY;      ALTER TABLE admin_sessions FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;          ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;    ALTER TABLE idempotency_keys FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- ===== app_anonymous: the public site ============================================================
GRANT SELECT (id, slug, title, client_name, summary, challenge, solution, outcomes, tech_stack, cover_image_url,
              gallery_urls, featured, status, published_at, sort_order, updated_at)
  ON projects TO app_anonymous;--> statement-breakpoint
CREATE POLICY projects_anon_select ON projects FOR SELECT TO app_anonymous
  USING (status = 'published' AND published_at IS NOT NULL AND published_at <= now());--> statement-breakpoint

-- INSERT only, no SELECT: an anonymous insert never uses RETURNING (the app generates id and reference code).
GRANT INSERT (id, reference_code, full_name, email, company, budget_tier, service_interest, project_brief,
              source_metadata, ip_hash, user_agent) ON inquiries TO app_anonymous;--> statement-breakpoint
CREATE POLICY inquiries_anon_insert ON inquiries FOR INSERT TO app_anonymous
  WITH CHECK (status = 'new' AND internal_notes IS NULL);--> statement-breakpoint

GRANT INSERT (actor_type, actor_id, action, resource_type, resource_id, metadata, ip_hash, request_id) ON audit_logs TO app_anonymous;--> statement-breakpoint
CREATE POLICY audit_anon_insert ON audit_logs FOR INSERT TO app_anonymous
  WITH CHECK (actor_type = 'public' AND actor_id IS NULL);--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE ON idempotency_keys TO app_anonymous;--> statement-breakpoint
CREATE POLICY idem_anon_select ON idempotency_keys FOR SELECT TO app_anonymous USING (scope LIKE 'public:%');--> statement-breakpoint
CREATE POLICY idem_anon_insert ON idempotency_keys FOR INSERT TO app_anonymous WITH CHECK (scope LIKE 'public:%');--> statement-breakpoint
CREATE POLICY idem_anon_update ON idempotency_keys FOR UPDATE TO app_anonymous USING (scope LIKE 'public:%') WITH CHECK (scope LIKE 'public:%');--> statement-breakpoint

-- ===== app_authenticated: the identity plane (credential check and session lifecycle) =============
-- No access to inquiries, projects or audit reads. It exists so a login never needs admin privileges.
GRANT SELECT (id, email, password_hash, full_name, role, mfa_enabled, mfa_secret_encrypted, is_active, last_login_at)
  ON admin_users TO app_authenticated;--> statement-breakpoint
GRANT UPDATE (last_login_at, updated_at) ON admin_users TO app_authenticated;--> statement-breakpoint
CREATE POLICY users_auth_select ON admin_users FOR SELECT TO app_authenticated USING (true);--> statement-breakpoint
CREATE POLICY users_auth_update ON admin_users FOR UPDATE TO app_authenticated
  USING (id = app_admin_id()) WITH CHECK (id = app_admin_id());--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE ON admin_sessions TO app_authenticated;--> statement-breakpoint
CREATE POLICY sessions_auth_select ON admin_sessions FOR SELECT TO app_authenticated USING (true);--> statement-breakpoint
CREATE POLICY sessions_auth_insert ON admin_sessions FOR INSERT TO app_authenticated
  WITH CHECK (revoked_at IS NULL AND expires_at <= absolute_expires_at);--> statement-breakpoint
CREATE POLICY sessions_auth_update ON admin_sessions FOR UPDATE TO app_authenticated USING (true) WITH CHECK (true);--> statement-breakpoint
GRANT DELETE ON admin_sessions TO app_authenticated;--> statement-breakpoint
CREATE POLICY sessions_auth_delete ON admin_sessions FOR DELETE TO app_authenticated
  USING (absolute_expires_at < now() - interval '1 day' OR revoked_at < now() - interval '1 day');--> statement-breakpoint

GRANT INSERT (actor_type, actor_id, action, resource_type, resource_id, metadata, ip_hash, request_id) ON audit_logs TO app_authenticated;--> statement-breakpoint
CREATE POLICY audit_auth_insert ON audit_logs FOR INSERT TO app_authenticated
  WITH CHECK (actor_type IN ('admin', 'public') AND action LIKE 'auth.%');--> statement-breakpoint

-- ===== app_admin: the data plane for a signed-in admin (claims set by withDbRole) ================
GRANT SELECT, UPDATE (status, internal_notes, updated_at), DELETE ON inquiries TO app_admin;--> statement-breakpoint
CREATE POLICY inquiries_admin_select ON inquiries FOR SELECT TO app_admin USING (app_admin_id() IS NOT NULL);--> statement-breakpoint
CREATE POLICY inquiries_admin_update ON inquiries FOR UPDATE TO app_admin
  USING (app_admin_id() IS NOT NULL) WITH CHECK (app_admin_id() IS NOT NULL);--> statement-breakpoint
CREATE POLICY inquiries_admin_delete ON inquiries FOR DELETE TO app_admin USING (app_admin_role() = 'owner');--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON projects TO app_admin;--> statement-breakpoint
CREATE POLICY projects_admin_select ON projects FOR SELECT TO app_admin USING (app_admin_id() IS NOT NULL);--> statement-breakpoint
CREATE POLICY projects_admin_insert ON projects FOR INSERT TO app_admin WITH CHECK (app_admin_id() IS NOT NULL);--> statement-breakpoint
CREATE POLICY projects_admin_update ON projects FOR UPDATE TO app_admin
  USING (app_admin_id() IS NOT NULL) WITH CHECK (app_admin_id() IS NOT NULL);--> statement-breakpoint
CREATE POLICY projects_admin_delete ON projects FOR DELETE TO app_admin USING (app_admin_role() = 'owner');--> statement-breakpoint

GRANT SELECT (id, email, full_name, role, mfa_enabled, is_active, last_login_at, created_at) ON admin_users TO app_admin;--> statement-breakpoint
CREATE POLICY users_admin_select ON admin_users FOR SELECT TO app_admin
  USING (id = app_admin_id() OR app_admin_role() = 'owner');--> statement-breakpoint

GRANT INSERT (actor_type, actor_id, action, resource_type, resource_id, metadata, ip_hash, request_id) ON audit_logs TO app_admin;--> statement-breakpoint
GRANT SELECT ON audit_logs TO app_admin;--> statement-breakpoint
CREATE POLICY audit_admin_insert ON audit_logs FOR INSERT TO app_admin
  WITH CHECK (actor_type = 'admin' AND actor_id = app_admin_id()::text);--> statement-breakpoint
CREATE POLICY audit_admin_select ON audit_logs FOR SELECT TO app_admin USING (app_admin_role() = 'owner');--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE ON idempotency_keys TO app_admin;--> statement-breakpoint
CREATE POLICY idem_admin_select ON idempotency_keys FOR SELECT TO app_admin USING (scope LIKE 'admin:%');--> statement-breakpoint
CREATE POLICY idem_admin_insert ON idempotency_keys FOR INSERT TO app_admin WITH CHECK (scope LIKE 'admin:%');--> statement-breakpoint
CREATE POLICY idem_admin_update ON idempotency_keys FOR UPDATE TO app_admin USING (scope LIKE 'admin:%') WITH CHECK (scope LIKE 'admin:%');--> statement-breakpoint

-- ===== app_worker: webhooks and the email-retry job. System work only; filled in by 2.3 and 3.4 ===
GRANT INSERT (actor_type, actor_id, action, resource_type, resource_id, metadata, ip_hash, request_id) ON audit_logs TO app_worker;--> statement-breakpoint
CREATE POLICY audit_worker_insert ON audit_logs FOR INSERT TO app_worker WITH CHECK (actor_type IN ('system', 'webhook'));--> statement-breakpoint

-- ===== audit_logs is append-only for EVERYONE, the owner included ================================
-- No UPDATE/DELETE/TRUNCATE privilege is granted to any app role (above). The triggers are the second layer.
CREATE OR REPLACE FUNCTION public.deny_audit_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public
AS $$ BEGIN RAISE EXCEPTION 'audit_logs is append-only'; END $$;--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update_delete BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.deny_audit_mutation();--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.deny_audit_mutation();--> statement-breakpoint

-- ===== updated_at maintenance ===================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public
AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;--> statement-breakpoint
CREATE TRIGGER inquiries_set_updated_at BEFORE UPDATE ON inquiries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER projects_set_updated_at BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER admin_users_set_updated_at BEFORE UPDATE ON admin_users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
```
3. Add a SQL self-check at the end of the same migration that **fails the migration** if the result is not what this step promises: every `public` table has `relrowsecurity AND relforcerowsecurity`; `has_table_privilege('app_anonymous','admin_users','SELECT')` is false; `has_table_privilege('app_admin','audit_logs','UPDATE')` and `'DELETE'` are false; no app role is a member of another app role.
4. Commit: `sec(rls): add app roles, default-deny RLS with FORCE, least-privilege grants and append-only audit`.

**Constraints & Guardrails.**
- **No `GRANT ALL`, no `PUBLIC` privilege, no role membership between app roles, no `SET ROLE`, no `SECURITY DEFINER`.**
- Every runtime role is `NOBYPASSRLS`, non-superuser, `NOINHERIT`. The owner is subject to `FORCE`; it can still read when it needs to by being granted nothing special: the seed and migrations use the owner, and the owner has `BYPASSRLS` only on managed Neon (a Neon owner is a member of `neon_superuser`). State which applies in `docs/MIGRATIONS.md`.
- RLS claims (`app.admin_id`, `app.admin_role`) are a **second** layer; `requireAdmin` in the DAL is the first. Say so in a comment at the top of the file.
- Anonymous inserts must not use `RETURNING` (no `SELECT` privilege on `inquiries`).
- **Verify:** that `FORCE ROW LEVEL SECURITY` plus an owner without `BYPASSRLS` still lets the seed and migrator work (they insert as the owner into `projects`/`admin_users`); if not, document that the seed runs through a one-statement `SET LOCAL ROLE` **inside the seed script only** or uses `ALTER TABLE … NO FORCE` around it, and report which.

**Verification Command & Done Criteria.**
```bash
export DATABASE_URL_UNPOOLED=postgres://postgres:postgres@localhost:54329/savriol
for r in ANON AUTH ADMIN WORKER; do export PROVISION_PW_$r="$(openssl rand -hex 16)"; done
npx tsx scripts/db-provision-roles.ts && npx tsx scripts/db-provision-roles.ts      # twice: idempotent
npm run db:migrate
psql "$DATABASE_URL_UNPOOLED" -Atc "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not (c.relrowsecurity and c.relforcerowsecurity)"   # 0
psql "$DATABASE_URL_UNPOOLED" -Atc "select count(*) from pg_policies where schemaname='public'"            # the number of CREATE POLICY lines (record it)
psql "$DATABASE_URL_UNPOOLED" -Atc "select rolname from pg_roles where rolname like 'app_%' and (rolsuper or rolbypassrls or rolinherit)"   # no rows
psql "$DATABASE_URL_UNPOOLED" -Atc "select has_table_privilege('app_anonymous','admin_users','SELECT'), has_table_privilege('app_admin','audit_logs','UPDATE')"   # f|f
npx tsc --noEmit && npm run lint
```
Done when: provisioning twice is a no-op, the migration applies, zero tables lack `FORCE`, no app role has a dangerous attribute, and the two privilege probes are `f|f`. The behavioral proof (allowed **and** denied paths) is Sub-step 4.2; do not skip it.

---

### Sub-step 1.4 — Deterministic migrations and rollback runbook

**Goal.** A safe migration runner, forward-only conventions, and `docs/MIGRATIONS.md` with an exact restore-based rollback.

**Exact Tasks.**
1. Create `scripts/owner-url.ts`: reads `DATABASE_URL_UNPOOLED` (loading `.env.local` first, shell variables win); exits 1 with a message that never contains the URL when it is missing, malformed, a `-pooler` host, or an `app_*` user. Returns `{ url, host }`.
2. Create `scripts/db-migrate.ts`: uses `drizzle-orm/node-postgres/migrator` `migrate(db, { migrationsFolder: './drizzle' })` on a `Pool({ max: 1 })` built from `owner-url`; prints `applied N of M` and the host (never the URL); exits non-zero on error; closes the pool. Add `scripts/db-verify.ts` (`npm run db:verify`) that compares `drizzle/meta/_journal.json` with `drizzle.__drizzle_migrations` and fails on a missing, extra or edited (hash-changed) migration.
3. Add `tests/unit/migrations-expand-only.test.ts`: scans every `drizzle/*.sql` (comments stripped) and fails on `DROP TABLE|COLUMN|SCHEMA|TYPE`, `ALTER TABLE … DROP`, `RENAME`, `ALTER COLUMN … TYPE`, `SET NOT NULL`, `ADD COLUMN … NOT NULL` without `DEFAULT`, a `TRUNCATE` statement, `DELETE FROM`, `UPDATE … SET`, and `REVOKE` (except the `REVOKE ALL … FROM PUBLIC` lines in 0001). Each rule has a sample string the test proves it matches, and the test has an `ALLOWED` list (empty) for reviewed exceptions.
4. Write `docs/MIGRATIONS.md` covering, with exact commands:
   - **Policy:** forward-only; no down migrations; a mistake is fixed by a **new** migration; applied migrations are never edited; `db:generate` after every schema change, never hand-edit generated SQL; custom SQL goes through `generate --custom`.
   - **Expand/contract:** a destructive change takes two deploys: deploy 1 adds the new structure and code that writes both; deploy 2 (after nothing reads the old) removes the old. The expand-only test enforces it.
   - **Environments:** local (container), CI (service container), preview (Neon schema-only branch), production. The owner URL exists only on a trusted machine or in a protected CI environment, never in the hosting runtime.
   - **Pre-flight for every production migration:** (a) create a restore point (Neon branch `pre-migrate-<date>`, instant and copy-on-write); (b) apply to a throwaway branch of production first; (c) `npm run db:migrate` then `npm run db:verify`; (d) run the role/RLS probe queries from 1.3.
   - **Rollback:** because there are no down migrations, rollback means restore. App-only problem: redeploy the previous deployment (instant); the previous app runs on the newer schema because migrations are expand-only. Data problem: restore production to the restore point (`neonctl branches restore <production> <pre-migrate-branch>` or the console), then redeploy the previous app. State plainly that a restore discards every write since the restore point, including inquiries and audit rows, so export what you need first.
   - **Rehearsal:** practise restore on the development branch before the first production migration.
5. Commit: `feat(db): add migration runner, verifier, expand-only guard and migration runbook`.

**Constraints & Guardrails.**
- The runner must refuse a pooled host and an `app_*` user; it must never print a connection string.
- Never run `drizzle-kit push` against anything shared; document that in `MIGRATIONS.md`.
- The expand-only test must fail when you add a `DROP COLUMN` migration (prove it, then delete the plant).

**Verification Command & Done Criteria.**
```bash
npm run db:migrate && npm run db:verify                    # "ok, 2 migrations applied and unchanged"
npm run db:migrate                                          # second run: "applied 0 of 2"
echo 'ALTER TABLE inquiries DROP COLUMN company;' > drizzle/0099_zz.sql
npx vitest run --project unit tests/unit/migrations-expand-only.test.ts; echo "exit=$?"   # fails
rm drizzle/0099_zz.sql
DATABASE_URL_UNPOOLED=postgres://app_admin:x@h/db npm run db:migrate 2>&1 | grep -c "owner"   # 1, and no password in the output
npx tsc --noEmit && npm run lint
```
Done when: re-running is a no-op, the verifier detects an edited migration (edit one byte, expect failure, revert), the planted `DROP COLUMN` fails the test, and `MIGRATIONS.md` contains each procedure above with commands.

---

### Sub-step 1.5 — Idempotent seed and initial admin bootstrap

**Goal.** A seed that is safe to re-run, populates the published case studies from the existing site content, and creates the first admin from environment credentials without ever printing them.

**Exact Tasks.**
1. Create `src/server/db/seed.ts` (run as `tsx src/server/db/seed.ts`; no `server-only`; connects with the **owner** from `scripts/owner-url.ts`; never imported by the app). Add `"db:seed": "tsx src/server/db/seed.ts"`.
2. **Projects.** Read the content source recorded in `docs/BACKEND_AUDIT.md` (for example `data/portfolio.ts`) and map each case study to a `projects` row (`slug`, `title`, `summary`, `challenge`, `solution`, `outcomes`, `tech_stack`, `featured`, `sort_order`; `status='published'`, `published_at=now()`). Insert with `INSERT … ON CONFLICT (slug) DO NOTHING` so a re-run never overwrites an edit made in the admin. Print `projects: inserted N, skipped M`. The mapping is a pure function in `src/server/db/seed-mapping.ts` with a unit test that asserts every slug matches `^[a-z0-9]+(-[a-z0-9]+)*$` and that none of the source fields is silently dropped (compare keys).
3. **Admin.** Read `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NAME` and `SEED_ADMIN_PASSWORD` from a **separate** schema in the seed file (not `getEnv()`): email via `z.email()` lower-cased, password 14 to 128 characters. Hash with Argon2id (`memoryCost: 19456, timeCost: 2, parallelism: 1`). Insert `role='owner'`, `is_active=true`, `mfa_enabled=false` with `ON CONFLICT (email) DO NOTHING`. If any `owner` already exists and `--force-additional` is not passed, print `admin exists: skipped` and make no change. The password is never printed, logged, or placed in an error.
4. After the seed, print counts only (`projects`, `admin_users`) and exit 0; on any error print the error **name** and exit 1.
5. Commit: `feat(db): add idempotent seed and initial admin bootstrap`.

**Constraints & Guardrails.**
- Never seed demo inquiries or fake admins. Never commit a seed password; `.env.example` shows `SEED_ADMIN_PASSWORD=` empty with a comment.
- The seed must work against the FORCE-RLS tables as decided in 1.3; if it needs an owner with `BYPASSRLS`, say so in its header comment.
- Admin creation runs once at bootstrap from a trusted machine; document that in `docs/LAUNCH_RUNBOOK.md` (4.5) and in the seed's `--help`.

**Verification Command & Done Criteria.**
```bash
SEED_ADMIN_EMAIL=owner@example.test SEED_ADMIN_NAME="Owner" SEED_ADMIN_PASSWORD="correct horse battery staple" npm run db:seed
SEED_ADMIN_EMAIL=owner@example.test SEED_ADMIN_NAME="Owner" SEED_ADMIN_PASSWORD="correct horse battery staple" npm run db:seed   # skipped, skipped
psql "$DATABASE_URL_UNPOOLED" -Atc "select (select count(*) from projects), (select count(*) from admin_users), (select count(*) from admin_users where password_hash like '\$argon2id\$%')"
#   N|1|1  (and N equals the number of case studies in the site content)
npm run db:seed 2>&1 | grep -ci "correct horse"            # 0: the password never appears in output
SEED_ADMIN_PASSWORD=short npm run db:seed; echo "exit=$?"  # exit=1
npx vitest run --project unit && npx tsc --noEmit && npm run lint
```
Done when: two runs leave one admin and no duplicate project, the stored hash is `argon2id`, the password never appears in any output, and the mapping test passes.

---

### Gate 1 — Quality checkpoint

**Automated gate commands.**
```bash
docker compose -f docker-compose.test.yml down -v && docker compose -f docker-compose.test.yml up -d --wait
for r in ANON AUTH ADMIN WORKER; do export PROVISION_PW_$r="$(openssl rand -hex 16)"; done
npx tsx scripts/db-provision-roles.ts && npm run db:migrate && npm run db:verify
npm run db:seed        # with the SEED_* variables
npx tsc --noEmit && npm run lint && npm run build && npm run test:unit
psql "$DATABASE_URL_UNPOOLED" -Atc "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relforcerowsecurity"   # 0
```

**Manual human verification checklist.**
- [ ] Read `drizzle/0001_roles_rls.sql` once, top to bottom, with `docs/BACKEND_PLAN.md` 1.3 beside it. Every table has `FORCE`, no `GRANT ALL`, no `PUBLIC` privilege.
- [ ] Connect as `app_anonymous` in `psql` and try `select * from admin_users;` (expect `permission denied`) and `update audit_logs set action='x';` (expect `permission denied`). Do the same as `app_admin` for the update.
- [ ] Try `SET ROLE app_admin;` as `app_anonymous`: it must fail (the roles are not members of each other).
- [ ] The owner connection string exists only on your machine/CI, not in any hosting-environment variable list.
- [ ] You accept the four-login-role design and the **extra** `app_worker` role (not in the brief: webhooks and the email-retry job need to write email status without admin rights).
- [ ] Enable now, one commit each: `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` (see Section 3).

---

## Phase 2 — Validation, Server Actions, Auth/RBAC, Intake Pipeline & Media Uploads

### Sub-step 2.1 — Strict input/output validators and sanitization

**Goal.** Reusable Zod schemas for every input the backend accepts, with normalization and injection-safe text rules, shared where a client form needs the same rules.

**Exact Tasks.**
1. Create `src/shared/validators/text.ts` (no `server-only`; client forms import it):

```ts
import { z } from 'zod';

/** Control characters, line/paragraph separators, bidi overrides and zero-width characters. */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f  ‪-‮⁦-⁩​-‍﻿]/g;
const TAG = /<\/?[a-z!][^>]*>/gi;

/** NFKC, strip control/bidi/zero-width, strip HTML tags, trim. Newlines survive only when `multiline`. */
export function cleanText(input: string, multiline = false): string {
  let s = input.normalize('NFKC').replace(CONTROL, '');
  s = s.replace(TAG, '');
  s = multiline ? s.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ');
  return s.trim();
}

const noResidualMarkup = (v: string) => !/[<>]/.test(v);

/** One line: cleaned, 1..max characters, no leftover angle brackets. */
export const line = (max: number, min = 1) =>
  z.string().transform((v) => cleanText(v)).pipe(z.string().min(min).max(max).refine(noResidualMarkup, 'Remove HTML or angle brackets.'));

export const optionalLine = (max: number) =>
  z.string().transform((v) => cleanText(v)).pipe(z.string().max(max).refine(noResidualMarkup, 'Remove HTML or angle brackets.'))
    .transform((v) => (v === '' ? undefined : v)).optional();

/** Multi-line plain text, min..max characters after cleaning. */
export const paragraph = (min: number, max: number) =>
  z.string().transform((v) => cleanText(v, true)).pipe(z.string().min(min).max(max).refine(noResidualMarkup, 'Remove HTML or angle brackets.'));

export const email = z.string().transform((v) => cleanText(v).toLowerCase()).pipe(z.string().max(254).pipe(z.email()));
export const slug = z.string().min(1).max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lower-case words joined by single hyphens.');
export const httpsUrl = z.url({ protocol: /^https$/ }).max(2048);
export const uuid = z.uuid();
export const idempotencyKey = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);
```
2. Create `src/shared/validators/inquiry.ts` (the `/start` form maps to it: track → `serviceInterest`, system constraint → `projectBrief`, doc/repo URL → `sourceMetadata.docUrl`):

```ts
import { z } from 'zod';
import { email, idempotencyKey, line, optionalLine, paragraph, httpsUrl } from './text';

export const BUDGET_TIERS = ['under_10k', '10k_25k', '25k_100k', '100k_plus', 'undisclosed'] as const;
export const SERVICE_INTERESTS = ['web_engineering', 'mcp_ai', 'edge_performance', 'security_audit', 'other'] as const;
export const MIN_BRIEF = 20;
export const MAX_BRIEF = 5000;

export const InquiryInput = z.strictObject({
  fullName: line(120),
  email,
  company: optionalLine(120),
  budgetTier: z.enum(BUDGET_TIERS).default('undisclosed'),
  serviceInterest: z.enum(SERVICE_INTERESTS),
  projectBrief: paragraph(MIN_BRIEF, MAX_BRIEF),
  docUrl: httpsUrl.optional(),
  /** Honeypot: a visitor never sees it, so it is always empty. */
  website: z.string().max(0).optional(),
  /** Epoch ms at which the form was shown (set client-side on mount). */
  startedAt: z.number().int().positive(),
  turnstileToken: z.string().min(10).max(2048),
  idempotencyKey,
});
export type InquiryInput = z.infer<typeof InquiryInput>;
```
3. Create `src/server/validators/admin.ts` (`server-only`) with strict objects for: `LoginInput` (`email`, `password` 1..128, optional `totpCode` `^\d{6}$`); `InquiryListQuery` (`status` optional enum, `cursor` optional ≤512 base64url, `limit` coerce 1..50 default 25); `InquiryStatusUpdate` (`id` uuid, `status` enum, `expectedUpdatedAt` ISO datetime); `InquiryNoteInput` (`id`, `note` `paragraph(1, 2000)`); `ProjectInput` (every column of `projects` that an editor sets: `slug`, `title`, `clientName`, `summary`, `challenge`, `solution`, `outcomes` (array ≤8 of strict `{metric, before, after, method}` lines), `techStack` (≤20 lines ≤40), `coverImageUrl`, `galleryUrls` (≤12), `featured`, `sortOrder` 0..10000); `ProjectUpdate` = `ProjectInput.partial().extend({ id, expectedUpdatedAt })`; `ProjectPublish` (`id`, `expectedUpdatedAt`); `ProjectReorder` (array ≤200 of `{ id, sortOrder }`, ids unique); `MediaPresignInput` (`filename` line(120), `contentType` enum of `image/webp|image/avif|image/png|image/jpeg`, `byteSize` int 1..5_242_880, optional `sha256` `^[0-9a-f]{64}$`).
4. Create `src/server/validators/parse.ts`: `parseOrThrow(schema, data)` returning the typed value or throwing `AppError('VALIDATION_ERROR', { fields })`, where `fields` maps the first issue per dotted path to the **schema's own message** (never the raw input value). Unknown keys become `{ [key]: 'Not allowed.' }`.
5. Create `tests/unit/validators.test.ts` covering, with named cases: valid inquiry passes and the email is lower-cased; each of **unknown key, missing email, brief of 19 characters, honeypot filled, name of 121 characters, bad budget, `<script>` in the name, bidi override and zero-width characters stripped, 5001-character brief, `http://` doc URL, `javascript:` doc URL** fails with the expected field path; `cleanText` keeps `\n` only in multiline mode; slug accepts `a-b-c` and rejects `-a`, `a--b`, `A`, `a_b`; `parseOrThrow` never echoes the input value in `fields`; presign rejects `image/svg+xml` and `byteSize` 5_242_881.
6. Commit: `feat(backend): add strict validators and text sanitization`.

**Constraints & Guardrails.**
- Every schema is `z.strictObject`; every string has a maximum; nothing accepts raw HTML.
- Do not put server-only code in `src/shared/**`. Do not duplicate a rule between `shared` and `server`: the server imports the shared schema.
- Sanitization is defense in depth; the output encoding rule stays: stored text is rendered as text by React, never with `dangerouslySetInnerHTML`.
- **Verify:** Zod's `z.url({ protocol })`, `.pipe`, `.transform` behavior in the installed version against the tests; report differences.

**Verification Command & Done Criteria.**
```bash
npx vitest run --project unit tests/unit/validators.test.ts       # all named cases pass
npx vitest run --project unit --coverage --coverage.include='src/shared/validators/**' --coverage.include='src/server/validators/**'   # >= 90% lines
grep -rn "dangerouslySetInnerHTML\|sql.raw" src | wc -l            # 0
npx tsc --noEmit && npm run lint
```
Done when: every named failing case fails with the expected path, coverage meets the bar, and tsc/lint are green.

---

### Sub-step 2.2 — Lead intake pipeline and Server Action

**Goal.** `submitInquiry` verifies a bot challenge, rejects spam cheaply, is idempotent, and stores the lead and an audit row in one transaction as `app_anonymous`.

**Exact Tasks.**
1. **Turnstile** — `src/server/security/turnstile.ts` (`server-only`). Fails closed: a token that does not verify is `VALIDATION_ERROR` with a generic message and a log reason; an unreachable or slow Cloudflare is `EXTERNAL_SERVICE_ERROR` (503), never a pass. One attempt, 3.5 s timeout (`AbortSignal.timeout`), no retry (tokens are single-use). The token and secret are never logged or placed in an error.

```ts
export interface VerifyTurnstileInput { token: string; ip?: string; expectedAction: string; idempotencyKey?: string }

export async function verifyTurnstile(input: VerifyTurnstileInput): Promise<void> {
  const env = getEnv();
  if (input.token.length === 0 || input.token.length > 2048) throw rejected('bad-token');
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: input.token });
  if (input.ip) body.set('remoteip', input.ip);
  if (input.idempotencyKey) body.set('idempotency_key', input.idempotencyKey);
  let res: Response;
  try {
    res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, cache: 'no-store', signal: AbortSignal.timeout(3500) });
  } catch (e) { throw unavailable(e instanceof Error ? e.name : 'network'); }
  if (!res.ok) throw unavailable(`http-${res.status}`);
  const json = SiteverifyResponse.safeParse(await res.json().catch(() => null));   // z.object({ success, hostname?, action?, 'error-codes'? })
  if (!json.success) throw unavailable('malformed');
  const r = json.data;
  if (!r.success) throw r['error-codes']?.includes('internal-error') ? unavailable('cf-internal') : rejected(r['error-codes']?.join(',') ?? 'no-code');
  const testMode = env.APP_ENV !== 'production' && env.TURNSTILE_ALLOW_TEST_KEYS === '1' && /^[123]x0+AA$/.test(env.TURNSTILE_SECRET_KEY);
  const hostOk = testMode || r.hostname === new URL(env.APP_URL).hostname || env.ALLOWED_ORIGINS.some((o) => new URL(o).hostname === r.hostname);
  if (!hostOk) throw rejected('hostname-mismatch');
  if (r.action && r.action !== input.expectedAction) throw rejected('action-mismatch');
}
```
   (`rejected(reason)` → `AppError('VALIDATION_ERROR', { publicMessage: 'Verification failed. Reload and try again.', cause: new Error(reason) })`; `unavailable(reason)` → `AppError('EXTERNAL_SERVICE_ERROR', { status: 503, cause: new Error(reason) })`.) The test-key relaxation keys off `APP_ENV` and an explicit flag, **not** `NODE_ENV`, because `next start` is always `NODE_ENV=production`, including in previews and E2E. **Verify** the siteverify field names against Cloudflare's current docs.
2. **Anti-spam** — `src/server/security/anti-spam.ts`: `assertHuman({ website, startedAt }, now = Date.now())`: a filled honeypot → `VALIDATION_ERROR` with the generic `Verification failed` message (no field name: do not tell a bot which field tripped); `age = now - startedAt`; `age < 3000` → same error; `age > 24 h` or `age < -60_000` → `VALIDATION_ERROR` with `fields: { startedAt: 'Reload the page and try again.' }`.
3. **Client IP and hash** — `src/server/security/client-ip.ts`: `getClientIp(headers)` reads `x-real-ip`, then the first `x-forwarded-for` entry (trusted **only** because the app is deployed behind Vercel, which sets them: say so in the file header), else `null`; `hashIp(ip)` = hex HMAC-SHA-256 with `IP_HASH_PEPPER` via `crypto.subtle`; `coarseUserAgent(ua)` → `Chrome | Safari | Firefox | Edge | Bot | Other` or `null`. Only the hash is stored.
4. **Idempotency service** — `src/server/services/idempotency.ts` (`server-only`): `canonicalSha256(value)` hashes JSON with keys sorted recursively and `undefined` dropped (order never changes the hash, any value change does); `beginIdempotent(tx, { scope, key, requestHash, ttlHours = 24 })`:
   - `INSERT … ON CONFLICT (scope, key) DO NOTHING RETURNING scope`; a returned row means this transaction owns the key → `{ kind: 'new' }`.
   - Otherwise `SELECT request_hash, state, response_snapshot, status_code`; if the hash differs → `AppError('CONFLICT', { publicMessage: 'That request key was already used for a different request.' })`; if `completed` → `{ kind: 'replay', snapshot, statusCode }`; if `in_progress` (another transaction committed without completing: should not happen) → `CONFLICT` with `retryAfterSeconds: 2`.
   - A concurrent request with the same key blocks on the unique index until the first commits, then sees `completed` and replays. An expired row (`expires_at <= now()`) is taken over in the same statement via `ON CONFLICT … DO UPDATE … WHERE idempotency_keys.expires_at <= now()`.
   - `completeIdempotent(tx, { scope, key, statusCode, snapshot })` sets `state='completed'`. Snapshots hold ids and reference codes only, never personal data.
5. **Service** — `src/server/services/inquiry.service.ts` (`server-only`): `createInquiry({ input, ipHash, userAgentFamily, requestId })` runs in `withDbRole('anonymous', { requestId }, …)`:
   1. `requestHash = canonicalSha256({ fullName, email, company, budgetTier, serviceInterest, projectBrief, docUrl })` (not the token or timing fields).
   2. `beginIdempotent(tx, { scope: 'public:inquiry', key, requestHash })`; on replay return `{ referenceCode, replayed: true }`.
   3. Generate `id = crypto.randomUUID()` and `referenceCode = 'SV-' + 8 characters of Crockford base32` from `crypto.getRandomValues` (alphabet `0123456789ABCDEFGHJKMNPQRSTVWXYZ`, matching the CHECK). On a unique violation of `inquiries_reference_code_uq` regenerate up to 3 times.
   4. `INSERT INTO inquiries (id, reference_code, …) VALUES …` **without** `RETURNING` (anonymous has no `SELECT`).
   5. `INSERT INTO audit_logs` with `actor_type='public'`, `action='inquiry.created'`, `resource_type='inquiry'`, `resource_id=id`, `metadata={ serviceInterest, budgetTier }`, `ip_hash`, `request_id`.
   6. `completeIdempotent(… 201, { referenceCode })`. Return `{ id, referenceCode, replayed: false }`.
   Everything is one transaction: a failure anywhere leaves no inquiry, no audit row and no key.
6. **Server Action** — `src/app/actions/inquiry.ts` (`'use server'`), shaped for `useActionState`:

```ts
export type InquiryActionState = ActionResult<{ referenceCode: string; replayed: boolean }> | null;

export async function submitInquiry(_prev: InquiryActionState, formData: FormData): Promise<InquiryActionState> {
  const requestId = (await headers()).get('x-request-id') ?? crypto.randomUUID();
  try {
    const raw = Object.fromEntries(formData);                       // then coerce startedAt to a number
    const input = parseOrThrow(InquiryInput, { ...raw, startedAt: Number(raw.startedAt) });
    assertHuman({ website: input.website, startedAt: input.startedAt });
    const h = await headers();
    const ip = getClientIp(h);
    await verifyTurnstile({ token: input.turnstileToken, ...(ip ? { ip } : {}), expectedAction: 'inquiry', idempotencyKey: input.idempotencyKey });
    const result = await createInquiry({ input, ipHash: ip ? await hashIp(ip) : null, userAgentFamily: coarseUserAgent(h.get('user-agent')), requestId });
    return ok({ referenceCode: result.referenceCode, replayed: result.replayed });
  } catch (error) {
    return fail(error);               // 3.3 adds the structured log of the cause here
  }
}
```
   Order is deliberate: **cheap checks first** (schema, honeypot, timing), then the network call (Turnstile), then the database. Rate limiting (3.1) is inserted **before** `parseOrThrow`. Email dispatch (2.3) is added after `createInquiry` via `after()`.
7. **The form (minimal, frontend-safe)**: if the audit (0.1) shows the existing contact/`/start` form is a Client Component, **do not rewrite it**. Add only a small adapter: a hidden `startedAt` set in `useEffect`, a hidden `idempotencyKey` from `crypto.randomUUID()` created once per mount and reused on retry, a visually hidden `website` input (`tabIndex={-1}`, `aria-hidden`, `autoComplete="off"`), the Turnstile widget in invisible/non-interactive mode writing `cf-turnstile-response` into `turnstileToken`, and `useActionState(submitInquiry, null)`. Success shows the reference code; errors show `error.message` and per-field `fields`. Keep the existing markup, classes and copy; the visual diff must be zero (0.1 baseline screenshots).
8. **CSP.** Turnstile needs `https://challenges.cloudflare.com` in `script-src`, `frame-src` and `connect-src` **on the form route only**. If the current CSP is a single global policy, add the host to that policy exactly as 3.2 specifies; do not add `'unsafe-inline'` or `'unsafe-eval'`. If the frontend uses the split Lane A (hash) / Lane B (nonce) model, the form route is Lane B and the nonce must be forwarded to the widget script tag.
9. Commit: `feat(backend): add transactional, idempotent, bot-checked lead intake`.

**Constraints & Guardrails.**
- Never log the token, the message, the email or the IP. The audit row holds ids and enums.
- The action must not leak whether the honeypot or the timing check tripped.
- Do not call email or any network service inside `withDbRole`.
- Do not change the form's visible markup, classes, copy or layout. Do not add client-side secrets: only `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is public.
- **Verify:** `useActionState` signature, that Server Actions in the installed Next.js 16 enforce same-origin by default, and that `headers()` is awaited.

**Verification Command & Done Criteria.**
```bash
npx vitest run --project unit tests/unit/anti-spam.test.ts tests/unit/idempotency-hash.test.ts tests/unit/turnstile.test.ts
#  anti-spam: filled honeypot -> VALIDATION_ERROR; 1 s -> VALIDATION_ERROR; 5 s -> pass; +61 s in the future -> field error; 24 h+1 ms -> field error
#  hash: key order does not change it; any value change does; undefined dropped
#  turnstile (undici MockAgent for the network, real decision code): success + wrong hostname -> rejected; success + wrong action -> rejected;
#     timeout -> EXTERNAL_SERVICE_ERROR 503; malformed body -> 503; success:false -> rejected; test secret accepted only when APP_ENV != production AND the flag is 1
npm run test:int -- inquiry         # (4.1 harness) 5 parallel calls, one key -> 1 inquiry, 1 audit row, identical referenceCode; same key + other body -> CONFLICT;
                                    #   forced failure after the insert (inject a throwing audit insert) -> no inquiry, no key persisted
npx tsc --noEmit && npm run lint && npm run build
```
Done when: the unit cases pass now, the integration cases pass once 4.1 exists (run them at the Phase 2 Gate), the form's visual diff against the 0.1 baseline is zero, and no log line contains the token, email or message.

---

### Sub-step 2.3 — Transactional emails

**Goal.** Send a confirmation to the visitor and an alert to the founder **after** the lead is committed, so a provider outage can never fail or lose a saved lead, and failures are retried.

**Exact Tasks.**
1. Additive migration (generate from the schema, do not hand-write): add to `inquiries` `clientEmailStatus` and `founderEmailStatus` (`text not null default 'pending'` with a `CHECK` in `('pending','sent','failed','delivered','bounced','complained')`), `emailAttempts integer not null default 0` (`CHECK >= 0`), `lastEmailAttemptAt timestamptz`, `clientEmailId text`, `founderEmailId text` (provider ids, for webhook matching). Extend `0001`-style grants in a new custom migration: `app_worker` gets `SELECT` on `inquiries` and `UPDATE (client_email_status, founder_email_status, email_attempts, last_email_attempt_at, client_email_id, founder_email_id, updated_at)`; its policies `USING (true)` for select and update **restricted to those columns by the column grant**. It may not read `internal_notes` (column-level `SELECT` list excludes it).
2. `src/server/email/client.ts`: `sendEmail({ to, subject, react, text, idempotencyKey, tags, replyTo? })` returns `{ ok: true, id } | { ok: false, retryable, reason }` and **never throws, never logs a recipient or body**. `EMAIL_TRANSPORT='resend'` calls `resend.emails.send(payload, { idempotencyKey })` with a 3.5 s abort; `'dry-run'` appends `{ to, subject, text, tags, at }` as one JSON line to `.test-emails/outbox.jsonl` (the module is imported dynamically only in that case, so production bundles never contain it). Retryable: network/timeout, 429, 5xx, `concurrent_idempotent_requests`; not retryable: other 4xx. Subjects and header values are stripped of `\r` and `\n`. **Verify:** the `idempotencyKey` send option and error shape (`error.statusCode`, `error.name`) in the installed `resend` package.
3. Templates in `src/server/email/templates/`: `InquiryConfirmationEmail.tsx` (reference code, a one-line summary of the service interest, the reply window from the site's own copy, **no copy of the visitor's message**) and `NewLeadAlertEmail.tsx` (reference code, name, email, company, budget, interest, brief, link to `/admin/leads/<id>`). Use `@react-email/components`; all dynamic values are React text children (escaped); every template has a plain-text alternative built from the same data. `replyTo` on the founder alert is the visitor's address; the confirmation's `replyTo` is the studio inbox.
4. `src/server/services/inquiry-email.service.ts`: `dispatchInquiryEmails(inquiryId)` runs as `app_worker`: read the row (`withDbRole('worker', …)`), skip any email already `sent`, send outside the transaction with `idempotencyKey = '<inquiryId>:client'` / `':founder'` (stable across retries), then record each outcome and increment `emailAttempts` in a short second transaction. Give up marking `failed` after 5 attempts and write an `audit_logs` row (`actor_type='system'`, `action='email.failed'`, ids only).
5. In `submitInquiry`, after a **non-replayed** `createInquiry`, call `after(() => dispatchInquiryEmails(result.id))` (`import { after } from 'next/server'`). The response never waits for email. **Verify** `after` is stable in the installed Next.js 16 and works in Server Actions.
6. Durable retry: `app/api/cron/email-retry/route.ts` (`GET`, `runtime='nodejs'`) requires `Authorization: Bearer ${CRON_SECRET}` (constant-time compare through SHA-256 digests), selects up to 25 inquiries with a `pending` or `failed` status, `emailAttempts < 5`, and `last_email_attempt_at < now() - interval '5 minutes'`, and dispatches them; returns only counts. Add `vercel.json` `crons`: `{ "path": "/api/cron/email-retry", "schedule": "0 6 * * *" }` (daily; `after()` is the primary path, the cron is the safety net).
7. Commit: `feat(email): add post-commit transactional email with retries and dry-run transport`.

**Constraints & Guardrails.**
- Email is never sent inside a database transaction and never awaited by the response.
- A provider error never changes the response to the visitor and never deletes the lead.
- Never log or return a recipient, a body, a provider message or the API key. Reasons are machine codes.
- Dry-run must be impossible in production: `env.ts` rejects it (0.3); additionally a unit test asserts `APP_ENV=production` + `EMAIL_TRANSPORT=dry-run` fails `getEnv()`.

**Verification Command & Done Criteria.**
```bash
npx vitest run --project unit tests/unit/email-client.test.ts
#  retryable vs not for statuses 429/500/503/422/401; CRLF stripped from subject; dry-run writes exactly one JSON line; no recipient/body/key in any logged string
npm run test:int -- email          # real DB: a committed inquiry gets both emails; a provider failure leaves the inquiry stored and status 'failed' then 'sent' on retry;
                                   #   a replayed submit sends nothing new; the worker role cannot read internal_notes (SQLSTATE 42501)
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/api/cron/email-retry                                  # 401
curl -s -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/email-retry                           # {"claimed":0,"sent":0,"failed":0}
npx tsc --noEmit && npm run lint && npm run build
```
Done when: a provider outage cannot lose or fail a lead (shown by the integration test), idempotency keys are stable across retries, the cron endpoint is 401 without the secret, and no log line contains personal data.

---

### Sub-step 2.4 — Hardened admin authentication, RBAC and route protection

**Goal.** Argon2id passwords, DB-backed sessions delivered as `__Host-` cookies, sliding rotation, revocation, RBAC guards that every admin entry point calls itself, TOTP-ready login, and `proxy.ts` protection that is a convenience and never the boundary.

**Exact Tasks.**
1. `src/server/security/password.ts`: `hashPassword(plain)` = Argon2id via `@node-rs/argon2` with `memoryCost: 19456` (KiB), `timeCost: 2`, `parallelism: 1` (OWASP minimum profile; raise on stronger hardware and record the choice); `verifyPassword(hash, plain)`; a module-level `DUMMY_HASH` computed once at startup so an unknown email costs the same time as a wrong password; `needsRehash(hash)` compares parameters. **Verify:** `Algorithm.Argon2id` and option names in the installed package.
2. `src/server/security/session.ts` (`server-only`), all DB access through `withDbRole('authenticated', …)`:
   - `generateToken()` = 32 bytes from `crypto.getRandomValues`, base64url. `hashToken(token)` = hex SHA-256 (what is stored).
   - Lifetimes as constants: **idle 30 min**, **rotate after 15 min of use**, **absolute 8 h**.
   - `createSession({ userId, ipHash, userAgentFamily })` inserts the hash, `expires_at = now + idle`, `absolute_expires_at = now + 8 h`, and returns the **raw token** (returned once, never stored, never logged).
   - `validateSession(token)`: look up by hash; reject if `revoked_at` is set, `now > expires_at`, or `now > absolute_expires_at`, or the user `is_active = false`; return `{ sessionId, user: { id, email, fullName, role, mfaEnabled } }`.
   - `touchOrRotate(session)`: on use, push `expires_at = min(now + idle, absolute)`; if the session is older than 15 minutes since the last rotation, **rotate**: insert a new session (new token), revoke the old one in the same transaction, and return the new raw token so the caller re-sets the cookie.
   - `revokeSession(sessionId)`, `revokeAllForUser(userId)` (password change, deactivation, "sign out everywhere").
3. `src/server/security/cookies.ts`: `SESSION_COOKIE = APP_ENV === 'production' ? '__Host-savriol_session' : 'savriol_session'`; `setSessionCookie(token, expiresAt)` / `clearSessionCookie()` via `(await cookies()).set({ name, value, httpOnly: true, secure: APP_ENV !== 'development', sameSite: 'lax', path: '/', expires })` with **no `Domain`** (required by the `__Host-` prefix). **Verify:** in Next.js 16 `cookies()` is async and `set` is only allowed in Server Actions and Route Handlers (not in Server Components).
4. `src/server/security/guards.ts` (`server-only`): `getSession = cache(async () => …)` (React `cache`, once per request) reading the cookie, calling `validateSession`; `requireAdmin(minRole: 'editor' | 'owner' = 'editor')` throws `AppError('UNAUTHORIZED')` with no session and `AppError('FORBIDDEN')` for an insufficient role (`owner` satisfies `editor`); `requireAdminPage(minRole)` is the same for Server Components and **redirects** to `/admin/login` (unauthenticated) or `/admin/login?error=forbidden`; `adminTx(minRole, fn)` calls `requireAdmin`, then `withDbRole('admin', { adminId, adminRole, requestId }, tx => fn(tx, admin))`. **Every** admin Server Action, Route Handler and page calls one of these itself; none relies on `proxy.ts`.
5. `src/server/security/request-guards.ts`: `assertSameOrigin(request)` for Route Handlers that change state (non-`GET`/`HEAD`/`OPTIONS`): require an `Origin` header whose origin is in `{ APP_URL } ∪ ALLOWED_ORIGINS`, else `AppError('FORBIDDEN')`; a missing or `null` Origin fails closed. (3.2 adds body limits and the CSP checks.) Server Actions are protected by Next's own Origin check plus `serverActions.allowedOrigins` (3.2).
6. `src/server/security/mfa.ts`: TOTP-ready, **verification only** (enrollment UI is outside this plan and is listed as follow-up in the runbook). `encryptSecret(plain)` / `decryptSecret(blob)` = AES-256-GCM with `ADMIN_MFA_ENCRYPTION_KEY` (random 12-byte IV, stored `iv.tag.ciphertext` base64url); `verifyTotp(encryptedSecret, code)` using `otpauth` (`new OTPAuth.TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret })`, `.validate({ token, window: 1 })`). A user with `mfa_enabled = true` cannot log in without a valid `totpCode`; replay of the same code inside its window is rejected by remembering the last accepted step in Redis (`SET mfa:last:<userId> <step> EX 90 NX`; use the Redis client from 3.1, so this branch is completed there).
7. `src/server/services/auth.service.ts`:
   - `login({ email, password, totpCode, ipHash, userAgentFamily, requestId })` as `app_authenticated`: normalize the email; load the user; **always** run one Argon2 verify (against `DUMMY_HASH` when the user is missing or inactive); on any failure return the **same** `AppError('UNAUTHORIZED', { publicMessage: 'Invalid email or password.' })` and write `audit_logs` `auth.login_failed` (`actor_type='public'`, `metadata: { reason: 'credentials' }`, no email); on success create a **new** session (never reuse an id: session fixation), set `last_login_at`, optionally rehash, write `auth.login` (`actor_type='admin'`, `actor_id=<uuid>`). Returns the raw token to the action, which sets the cookie.
   - `logout()` revokes the current session, clears the cookie, writes `auth.logout`.
8. `src/app/actions/auth.ts` (`'use server'`): `loginAction(_prev, formData)` (validate with `LoginInput`, call `login`, set the cookie, `redirect('/admin')` on success), `logoutAction()`. Neither returns a different message for "no such user" and "wrong password".
9. `src/proxy.ts` (**merge** with the existing file recorded in 0.1; do not drop its current CSP, `Link` or `Vary` behavior): for `/admin/**` (except `/admin/login`) with **no** session cookie, redirect to `/admin/login?next=<path>`; for `/api/admin/**` without a cookie return `401` JSON. Skip `_next/*`, static files and `/api/health*`. Add an `x-request-id` (reuse a valid incoming one, else `crypto.randomUUID()`) to the forwarded request headers (used by 3.3). The proxy checks that a cookie **exists**, nothing more: it is explicitly commented as non-authoritative.
10. Minimal admin shell only as far as needed to prove the flow: `app/admin/login/page.tsx` (a Client Component form using `useActionState`) and a protected `app/admin/page.tsx` that calls `requireAdminPage()`. Match the site's existing design tokens and do not touch frozen files. Pages under `/admin` set `export const dynamic = 'force-dynamic'` **unless** `cacheComponents` is on (then they simply read `cookies()`, which makes them dynamic); **Verify** against the installed Next.js 16 and follow its error message if the segment config is rejected. Add `<meta name="robots" content="noindex">` via `metadata.robots`.
11. Commit: `feat(auth): add argon2id, db-backed sessions, rbac guards and protected admin routes`.

**Constraints & Guardrails.**
- Never store or log a raw token, password, TOTP secret or cookie value. Never return which of email/password was wrong. Constant work for a missing user.
- A session cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` outside development, `__Host-` in production, never with a `Domain`.
- `proxy.ts` is never the only check. Every admin handler calls `requireAdmin`/`adminTx` itself, and a test (4.1) proves a handler is `401` with the proxy bypassed.
- Do not add Auth.js or any auth library: see the decision matrix in Section 3.
- Do not edit frozen components; the login page reuses existing tokens and primitives.

**Verification Command & Done Criteria.**
```bash
npm run test:int -- auth
#  login ok -> cookie set; the stored token_hash != cookie value and equals sha256(cookie); wrong password and unknown email -> identical error and similar timing (within 3x, 20 samples);
#  inactive user -> same error; session past idle -> UNAUTHORIZED; past absolute -> UNAUTHORIZED even if recently used; revoked -> UNAUTHORIZED;
#  rotation after 15 min creates a new token and the old one stops working; "sign out everywhere" kills all sessions;
#  editor calling an owner-only guard -> FORBIDDEN; mfa_enabled user without code -> UNAUTHORIZED, with a valid code -> ok, same code twice -> UNAUTHORIZED
curl -si localhost:3000/admin | head -3                         # 307 -> /admin/login?next=/admin
curl -si localhost:3000/api/admin/leads | head -1               # 401
curl -si -H "x-middleware-subrequest: 1" localhost:3000/api/admin/leads | head -1    # still 401: handler guards itself
npx tsc --noEmit && npm run lint && npm run build
```
Done when: every case above passes, the cookie has the attributes above (inspect `Set-Cookie`), and a handler called with the proxy bypassed is still `401`.

---

### Sub-step 2.5 — Admin CRUD, audit and cache revalidation

**Goal.** Lead and case-study management as Server Actions plus a JSON endpoint for tooling, every mutation audit-logged in the same transaction, with the public pages updated immediately.

**Exact Tasks.**
1. **Leads** — `src/server/services/lead.service.ts`, all through `adminTx('editor', …)`:
   - `listInquiries({ status?, cursor?, limit })`: keyset pagination on `(created_at desc, id desc)`; the cursor is base64url JSON `{ createdAt, id }` validated by Zod; fetch `limit + 1` to compute `nextCursor`; **never** offset pagination. Returns rows without `internal_notes` in list view and a `nextCursor`.
   - `getInquiry(id)` (includes `internal_notes`); `NOT_FOUND` when missing.
   - `updateInquiryStatus({ id, status, expectedUpdatedAt })`: allowed transitions only (`new→reviewing|archived`, `reviewing→qualified|archived`, `qualified→proposal_sent|archived`, `proposal_sent→won|archived|qualified`, `won→archived`, `archived→new`); `UPDATE … WHERE id = $1 AND updated_at = $2 RETURNING …`; zero rows → `CONFLICT` ("This lead changed. Reload."); illegal transition → `VALIDATION_ERROR`. Writes `audit_logs` `lead.status_changed` with `{ from, to }`.
   - `appendInquiryNote({ id, note })`: appends `\n[<ISO time> <adminId>] <note>` to `internal_notes` in SQL (`internal_notes = coalesce(internal_notes,'') || $1`), capped at 20,000 characters total (`CHECK` or service check → `VALIDATION_ERROR`); audit `lead.note_added` with `{ length }` only, **not** the note.
2. **Projects** — `src/server/services/project.service.ts`:
   - `createProject`, `updateProject` (OCC on `expectedUpdatedAt`), `publishProject` (sets `status='published'`, `published_at = coalesce(published_at, now())`), `unpublishProject` (→ `draft`), `archiveProject`, `reorderProjects` (one transaction, `sort_order` per id, ids validated to exist), `deleteProject` (owner only: `adminTx('owner', …)`). Slug unique violation (`23505` on `projects_slug_uq`) → `CONFLICT` with `fields: { slug: 'That slug is already used.' }`; map by SQLSTATE and constraint name, never by message text. Every mutation writes an audit row with `{ fields: <names only> }`.
3. **Cache (Next.js 16 Cache Components).** Public reads live in `src/server/services/public-content.service.ts`:

```ts
import { cacheLife, cacheTag } from 'next/cache';

export async function getPublishedProjects() {
  'use cache';
  cacheLife('hours');
  cacheTag('projects');
  return withDbRole('anonymous', {}, (tx) => tx.select(/* public columns */).from(projects).orderBy(projects.sortOrder, projects.id));
}
export async function getPublishedProject(slug: string) {
  'use cache';
  cacheLife('hours');
  cacheTag('projects', `project:${slug}`);
  return withDbRole('anonymous', {}, (tx) => /* by slug, null when missing */);
}
```
   Server Actions that mutate call `updateTag('projects')` and `updateTag('project:<slug>')` (and the **old** slug when it changed) after the transaction commits: read-your-writes. Route Handlers and webhooks use `revalidateTag('projects', 'max')`. **Nothing inside a `'use cache'` function reads `cookies()`, `headers()` or `searchParams`.** Public pages call these functions and call `notFound()` on `null` so an unknown slug is a real 404 (set `dynamicParams = false` where `generateStaticParams` covers all slugs). **Verify** `cacheTag`, `cacheLife` profiles, `updateTag` and the `revalidateTag(tag, profile)` signature in the installed Next.js 16, and that the project builds with `cacheComponents: true`; if the repo has it off, follow the audit's decision and use `unstable_cache` tags equivalently, recording the choice.
4. **Actions** — `src/app/actions/admin-leads.ts`, `src/app/actions/admin-projects.ts` (`'use server'`): each action parses its input with the 2.1 schema, calls the service (which re-checks authorization), calls `updateTag`, and returns `ActionResult`. Each has a distinct audit action string.
5. **JSON endpoint for tooling** — `app/api/admin/leads/route.ts` `GET`: `await requireAdmin()`, parse `InquiryListQuery` from `searchParams` (awaited), return `jsonOk({ leads, nextCursor })`; errors through `jsonError`. `Cache-Control: no-store`.
6. Minimal admin pages `app/admin/leads/page.tsx`, `app/admin/leads/[id]/page.tsx`, `app/admin/projects/page.tsx` (Server Components calling `requireAdminPage()`; `params` and `searchParams` are **awaited**), enough to drive the E2E in 4.3: a table with status filter and "Load more", a detail view with status select and notes, and a projects list with publish/unpublish. Reuse existing tokens; no new design.
7. Commit: `feat(admin): add lead and case-study management with audit and cache invalidation`.

**Constraints & Guardrails.**
- Audit metadata holds ids, versions, field names and counts: never names, emails, notes, brief text or IPs.
- Every state-changing action uses optimistic concurrency or an idempotent shape; a double submit must not double-apply.
- No offset pagination. No `select *` on `inquiries` in a list view. `internal_notes` is read only in the detail view.
- RLS is the second layer: also prove an `editor` cannot `deleteProject` (service `FORBIDDEN`, and SQL `0` rows even if the service were bypassed, shown in 4.2).

**Verification Command & Done Criteria.**
```bash
npm run test:int -- admin
#  keyset pagination: 60 rows, limit 25 -> pages of 25/25/10, no duplicate or missing id, stable under inserts between pages
#  OCC: two concurrent status updates with the same expectedUpdatedAt -> one succeeds, one CONFLICT; audit has exactly one lead.status_changed
#  illegal transition (new -> won) -> VALIDATION_ERROR; editor delete -> FORBIDDEN; duplicate slug -> CONFLICT with fields.slug
#  publish -> public query sees the project; unpublish -> it disappears; every mutation produced one audit row with metadata free of PII
curl -si localhost:3000/api/admin/leads | head -1                        # 401 unauthenticated
npx tsc --noEmit && npm run lint && npm run build
```
Done when: the cases pass and, in a browser, publishing a project in the admin changes the public portfolio page immediately (no manual refresh of the cache).

---

### Sub-step 2.6 — Secure media and asset upload pipeline

**Goal.** Admin-only presigned uploads to R2, a strict MIME allow-list, a 5 MB ceiling, server-side magic-byte verification, random object keys, and a CSP that only widens for the exact hosts used.

**Exact Tasks.**
1. Additive migration `media_assets`: `id uuid pk`, `object_key text unique not null`, `content_type text not null`, `byte_size integer not null CHECK (byte_size between 1 and 5242880)`, `sha256 char(64)`, `status text not null default 'pending' CHECK (status in ('pending','verified','rejected'))`, `width integer`, `height integer`, `uploaded_by uuid references admin_users(id) on delete set null`, `created_at`, `updated_at`. RLS enabled and forced; `app_admin` may `SELECT`, `INSERT`, `UPDATE (status, width, height, byte_size, updated_at)`; no anonymous access (public images are served by URL from `R2_PUBLIC_BASE_URL`, not through the table). Policies `USING (app_admin_id() IS NOT NULL)`.
2. `src/server/storage/r2.ts` (`server-only`): an `S3Client` for `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` (`region: 'auto'`, path-style not required), lazily constructed. `presignPut({ key, contentType, byteSize })` = `getSignedUrl(client, new PutObjectCommand({ Bucket, Key: key, ContentType: contentType, ContentLength: byteSize }), { expiresIn: 300 })` so the browser can upload **only** that key, that type, that size, for 5 minutes. `headObject(key)`, `getRange(key, 'bytes=0-31')`, `deleteObject(key)`. **Verify** that the presigner signs `content-type` and `content-length` as headers in the installed AWS SDK version (use `signableHeaders` / `unhoistableHeaders` if needed) and that R2 accepts them; report if not.
3. `src/server/storage/magic-bytes.ts`: `detectImageType(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | 'image/avif' | null` by signature: PNG `89 50 4E 47 0D 0A 1A 0A`; JPEG `FF D8 FF`; WebP `RIFF` at 0..3 and `WEBP` at 8..11; AVIF `ftyp` at 4..7 with brand `avif` or `avis` at 8..11. **Never** trust the extension, the declared type or the filename.
4. `src/server/services/media.service.ts` (`adminTx('editor', …)` for DB work):
   - `createPresignedUpload(input)`: validate `MediaPresignInput`; derive the extension **from the MIME type** (`webp|avif|png|jpg`), never from the filename; key = `media/<yyyy>/<uuid>.<ext>` (random, unguessable, no user text, no `..`, no overwrite: `PutObject` with `If-None-Match: *` if R2 supports it, else a fresh UUID per request); insert a `pending` row; audit `media.presigned` with `{ contentType, byteSize }`; return `{ uploadUrl, objectKey, expiresInSeconds: 300, requiredHeaders: { 'Content-Type': contentType } }`.
   - `verifyUpload({ objectKey })`: load the `pending` row (must belong to this admin or the admin is an owner); `headObject` → `ContentLength` must equal the row's `byte_size` and be ≤ 5 MB, `ContentType` must equal the declared type; `getRange(0..31)` → `detectImageType` must equal the declared type; on **any** failure delete the object, mark the row `rejected`, audit `media.rejected` with the reason code, and throw `VALIDATION_ERROR`. On success mark `verified` and return `{ url: R2_PUBLIC_BASE_URL + '/' + objectKey }`.
5. Route Handlers: `app/api/admin/uploads/presign/route.ts` and `app/api/admin/uploads/verify/route.ts` (`POST`, `runtime='nodejs'`): `assertSameOrigin`, `await requireAdmin()`, size-limited JSON body (3.2), Zod parse, service call, `jsonOk`/`jsonError`. Presign is rate limited in 3.1.
6. **CSP alignment** (record in `docs/BACKEND_AUDIT.md` and apply to the existing policy; do not loosen `script-src` or `frame-ancestors`): `img-src` += the host of `R2_PUBLIC_BASE_URL`; `connect-src` += `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` **on admin routes only** when the policy is route-split; `next.config` `images.remotePatterns` += that public host with `pathname: '/media/**'`. R2 bucket CORS: `AllowedOrigins: [APP_URL]`, `AllowedMethods: ['PUT']`, `AllowedHeaders: ['Content-Type']`, `MaxAgeSeconds: 3600`; never `*`.
7. Housekeeping: a daily job (in `app/api/cron/media-cleanup/route.ts`, bearer-protected like 2.3) deletes `pending` rows and their objects older than 24 h; and an R2 lifecycle rule on the bucket deletes anything under an `incoming/` prefix older than 1 day if you choose to upload there first (document, optional).
8. Commit: `feat(media): add admin-only presigned uploads with magic-byte verification`.

**Constraints & Guardrails.**
- Allow-list only: `image/webp`, `image/avif`, `image/png`, `image/jpeg`. No SVG (script-capable), no GIF, no PDF.
- The browser never learns the bucket credentials; the presigned URL is single-key, single-type, 5 minutes.
- A custom domain on a bucket makes **every** object public: the bucket holds public media only. Say so in `docs/LAUNCH_RUNBOOK.md`.
- An upload is reachable at its public URL between `PUT` and `verify`; that window is bounded by the random key and the cleanup job; record it as an accepted limit.

**Verification Command & Done Criteria.**
```bash
npx vitest run --project unit tests/unit/magic-bytes.test.ts
#  real PNG/JPEG/WebP/AVIF header bytes detected; a PNG renamed .jpg detected as png; HTML/SVG/zip/empty/31-byte inputs -> null
npm run test:int -- media          # fake S3 (e.g. a local MinIO container) : presign as editor ok; presign unauthenticated 401; contentType image/svg+xml -> 422;
                                   #   byteSize 5_242_881 -> 422; object key contains no filename and matches ^media/\d{4}/[0-9a-f-]{36}\.(webp|avif|png|jpg)$;
                                   #   uploading a 1 KB text file declared as image/png -> verify rejects, object deleted, row 'rejected'
curl -si -X POST localhost:3000/api/admin/uploads/presign -H 'content-type: application/json' -d '{}' | head -1       # 401 (or 403 for a foreign Origin)
npx tsc --noEmit && npm run lint && npm run build
```
Done when: every rejection case leaves no object in the bucket, no `verified` row exists for a file that fails the magic-byte check, and the CSP header on the public pages is byte-identical to the 0.1 baseline plus only the `img-src` host.

---

### Gate 2 — Quality checkpoint

**Automated gate commands.**
```bash
docker compose -f docker-compose.test.yml up -d --wait          # postgres, redis, SRH (4.1)
npx tsc --noEmit && npm run lint && npm run check:server-only && npm run build
npm run test:unit && npm run test:int -- inquiry email auth admin media
npx vitest run --project unit --coverage --coverage.include='src/server/**' --coverage.include='src/shared/**'   # record the number
grep -rn "console\." src/server app/api | wc -l                  # 0
grep -rn "dangerouslySetInnerHTML\|sql.raw" src app | wc -l      # 0 (outside the audited JSON-LD component)
```

**Manual human verification checklist.**
- [ ] In a browser: submit the real form once with the Turnstile **test** keys; you see a reference code; the lead appears in `/admin/leads`; both emails are in `.test-emails/outbox.jsonl`.
- [ ] Submit the same form twice quickly (double click): one lead.
- [ ] Fill the hidden honeypot with DevTools and submit: a generic failure, no lead, no field name revealed.
- [ ] Open `/admin` in a private window: redirected to the login page. Sign in with the seeded owner. Sign out. The old cookie no longer works.
- [ ] In DevTools → Application → Cookies: `HttpOnly`, `SameSite=Lax`, `Path=/`; in a production-like run `Secure` and the `__Host-` prefix.
- [ ] Publish and unpublish a project; the public page changes immediately.
- [ ] Upload a real PNG through the admin; then try a text file renamed `.png`: rejected, and gone from the bucket.
- [ ] The site looks and behaves exactly as at the 0.1 baseline (home, case study, 404; animations, smooth scroll, theme); the CSP header differs from the baseline only by the sources named in 2.2 and 2.6.
- [ ] `docs/BACKEND_PROGRESS.md` shows 2.1–2.6 ticked.

---

## Phase 3 — Production Security Hardening, Rate Limiting & Observability

### Sub-step 3.1 — Distributed sliding-window rate limiting

**Goal.** Upstash sliding-window limits per IP hash, per email hash and per endpoint, with `Retry-After`/`RateLimit-*` headers and an explicit fail-closed or fail-open policy for each endpoint.

**Exact Tasks.**
1. `src/server/security/redis.ts`: lazy `new Redis({ url, token, retry: false })` (a failing Redis must fail fast, not queue backoff). `src/server/security/ratelimit.ts` (`server-only`) builds the limiters once:

| Limiter name | Key | Algorithm | Applies to | If Redis fails |
|---|---|---|---|---|
| `inquiry-burst` | `ip` hash | `slidingWindow(3, '10 m')` | `submitInquiry` | **fail open** to the in-memory fallback below |
| `inquiry-hour` | `ip` hash | `slidingWindow(8, '1 h')` | `submitInquiry` | fail open (fallback) |
| `inquiry-email` | email hash | `slidingWindow(3, '24 h')` | `submitInquiry` | fail open (fallback) |
| `login-ip` | `ip` hash | `slidingWindow(10, '15 m')` | `loginAction` | **fail closed** (503) |
| `login-email` | email hash | `slidingWindow(5, '15 m')` | `loginAction` | **fail closed** (503) |
| `admin-api` | admin id (else ip hash) | `slidingWindow(120, '1 m')` | `/api/admin/**` and admin actions | fail closed |
| `presign` | admin id | `slidingWindow(20, '10 m')` | upload presign/verify | fail closed |

   Each limiter: `new Ratelimit({ redis, prefix: 'rl:<name>', limiter: Ratelimit.slidingWindow(n, w), ephemeralCache: new Map(), timeout: 400, analytics: false })`. **Verify** in the installed `@upstash/ratelimit`: the `timeout` option, that `limit()` returns `reason: 'timeout'` when it elapses (this is how a dead Redis is detected: do not rely on an exception), and the `slidingWindow` window string format.
2. API:

```ts
export type LimitName = 'inquiry-burst' | 'inquiry-hour' | 'inquiry-email' | 'login-ip' | 'login-email' | 'admin-api' | 'presign';
export interface Limit { success: boolean; limit: number; remaining: number; resetAtMs: number; enforced: boolean }

/** Consume one unit. Applies the failure policy in the table above. Throws AppError('RATE_LIMITED', { retryAfterSeconds })
 *  when over the limit, and AppError('EXTERNAL_SERVICE_ERROR', { status: 503 }) for a fail-closed limiter whose backend is down. */
export async function enforce(name: LimitName, key: string): Promise<Limit>;
export function rateHeaders(l: Limit): Record<string, string>;   // Retry-After (only when blocked), RateLimit-Limit/-Remaining/-Reset, X-RateLimit-* for older clients
```
   - Keys never contain a raw IP or email: `await hashIp(ip)` / `hashEmail(email)` (HMAC with `IP_HASH_PEPPER` and a different context string so the two hashes differ).
   - Missing IP (`null`) maps to the shared key `unknown`, which is **stricter** for the inquiry limiters (the limit is divided by 3) so an attacker cannot gain by hiding.
   - **In-memory fallback** (`src/server/security/memory-limiter.ts`) used only by the three `inquiry-*` limiters when Redis is down: a bounded Map (max 5,000 keys, LRU eviction), per-instance sliding window, and a hard process-local ceiling of 30 inquiries per minute. It is deliberately conservative; it is not a distributed guarantee. The decision to fail open for the lead form and closed for logins is recorded in `docs/BACKEND_AUDIT.md`.
3. Wire in, **before any work** (cheapest rejection first):
   - `submitInquiry`: `enforce('inquiry-burst', ipKey)`, `enforce('inquiry-hour', ipKey)` before `parseOrThrow`; `enforce('inquiry-email', emailKey)` after parsing the email.
   - `loginAction`: `enforce('login-ip', ipKey)`, `enforce('login-email', emailKey)` before the password check; after **5** failures on `login-email` the same limiter is the lockout for the remaining window; a **successful** login does not reset the IP counter.
   - Route Handlers under `/api/admin/**`: `enforce('admin-api', adminId ?? ipKey)` after `requireAdmin`, and attach `rateHeaders` to every response (success and error). Upload presign/verify also `enforce('presign', adminId)`.
   - Server Actions cannot set response headers: they return `fail(error)` whose `retryAfterSeconds` the form shows ("Try again in N seconds").
4. Uniform 429 body: `jsonError` (0.4) with `Retry-After` and the `RateLimit-*` headers; never reveal which limiter fired.
5. Commit: `feat(security): add sliding-window rate limits with explicit fail policies`.

**Constraints & Guardrails.**
- A fail-closed limiter returns **503**, not 200: never silently allow a login attempt because Redis is down.
- Limits are per hashed key; a raw IP or email never reaches Redis, logs or errors.
- Do not put rate limiting in `proxy.ts` for this plan (it must stay light and has no per-action context); the limiters live next to the code they protect.
- Do not read `x-forwarded-for` blindly outside `getClientIp` (trusted only behind Vercel; the header comment says so).

**Verification Command & Done Criteria.**
```bash
npm run test:int -- ratelimit      # Redis + SRH containers (4.1), real @upstash/ratelimit
#  inquiry-burst: 3 allowed, the 4th -> RATE_LIMITED with retryAfterSeconds > 0 and Retry-After header; a different ip hash has its own budget;
#  12 parallel calls on one key admit exactly 3; login-email: 5 allowed then blocked even from different IPs;
#  stop the Redis container: login -> 503 (fail closed); inquiry -> still accepted via the memory fallback, and the 31st in a minute is rejected;
#  Redis keys contain no '@' and no dotted-quad: scan with KEYS rl:* and assert
npx vitest run --project unit tests/unit/memory-limiter.test.ts     # bounded size, LRU, window slide
npx tsc --noEmit && npm run lint && npm run build
```
Done when: every case above passes, including both Redis-outage behaviors, and no key in Redis contains personal data.

---

### Sub-step 3.2 — CSRF/Origin guard, request-size limits and CSP alignment

**Goal.** Every state-changing entry point rejects foreign origins and oversize bodies, and the CSP is proven to allow exactly the third parties in use without loosening `script-src` or `frame-ancestors`.

**Exact Tasks.**
1. Extend `src/server/security/request-guards.ts` (started in 2.4):
   - `assertSameOrigin(request)` (as 2.4); add `assertSameSite(request)`: if `Sec-Fetch-Site` is present it must be `same-origin` (or `none` for a top-level navigation `GET`), and a `cross-site` state-changing request is `FORBIDDEN` regardless of `Origin`.
   - `readJsonLimited<T>(request, schema, maxBytes)`: require `Content-Type: application/json`; reject a larger `Content-Length` with `413` before reading; read the body as a stream and abort at `maxBytes + 1`; invalid JSON → `400` (`VALIDATION_ERROR` with a generic message); schema failure → `422`. Defaults: 16 KB general, 2 KB for presign, 64 KB for the webhook (3.4).
   - A `guardMutation(request)` wrapper = `assertSameOrigin` + `assertSameSite` used by **every** non-GET Route Handler. Add a unit test that fails when a Route Handler file exporting `POST|PUT|PATCH|DELETE` does not call `guardMutation` (except `app/api/webhooks/**` and `app/api/cron/**`, which authenticate by signature/bearer and are listed in an allow-list with the reason).
2. `next.config.*`: `experimental.serverActions.allowedOrigins = [APP_URL host, …ALLOWED_ORIGINS hosts]` and `bodySizeLimit: '100kb'` (the inquiry form is ≤ 5 KB of text). Do not enable `serverActions.allowedOrigins: ['*']`. **Verify** option names against the installed Next.js 16.
3. **CSP.** Read the policy recorded in 0.1. Add exactly these, and nothing else, using the project's existing mechanism (header config, `proxy.ts`, per-route nonce or build-time hashes):
   - Form route (`/start` or the contact page): `script-src` += `https://challenges.cloudflare.com`; `frame-src` += `https://challenges.cloudflare.com`; `connect-src` += `https://challenges.cloudflare.com`.
   - Admin routes: `connect-src` += the R2 S3 host (2.6) and `img-src` += the R2 public host.
   - Everywhere: unchanged `default-src`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, `form-action 'self'`.
   - If the frontend uses the split model (public routes static with build-time hashes, dynamic routes with a per-request nonce and `'strict-dynamic'`), keep it: the form and admin routes are dynamic (nonce) routes; the public portfolio stays static. Do **not** introduce a nonce on public static routes: it would disable edge caching.
4. `scripts/verify-csp.mjs <baseUrl>`: fetch `/`, `/work/<a published slug>`, the form route, `/admin/login`; parse `Content-Security-Policy`; assert (a) no `'unsafe-eval'` and no `'unsafe-inline'` in `script-src` in production mode; (b) `challenges.cloudflare.com` appears in `script-src`/`frame-src`/`connect-src` **only** on the form route and not on `/`; (c) `frame-ancestors 'none'`; (d) the R2 hosts appear only where expected; (e) the policy on `/` equals the 0.1 baseline (stored at `docs/csp-baseline.txt`) plus nothing. Exit 1 with a diff on any violation.
5. Add `x-request-id` propagation if not done in 2.4 (the proxy sets it; handlers echo it).
6. Commit: `sec(http): add origin and fetch-metadata guards, body limits and verified CSP alignment`.

**Constraints & Guardrails.**
- Never loosen `script-src` (no `'unsafe-inline'`, no `'unsafe-eval'`, no wildcards, no `data:` scripts) and never touch `frame-ancestors`, HSTS, COOP, CORP, Permissions-Policy or Referrer-Policy.
- A missing or `null` `Origin` on a state-changing request is `FORBIDDEN`.
- Do not apply these guards to webhooks/cron (they authenticate differently); the allow-list makes that explicit and reviewed.

**Verification Command & Done Criteria.**
```bash
npm run build && npm run start &  sleep 5
node scripts/verify-csp.mjs http://localhost:3000                               # exits 0 and prints the four checks
curl -si -X POST localhost:3000/api/admin/uploads/presign -H 'origin: https://evil.example' -H 'content-type: application/json' -d '{}' | head -1   # 403
curl -si -X POST localhost:3000/api/admin/uploads/presign -H "origin: $APP_URL" -H 'content-type: application/json' --data-binary @<(head -c 70000 /dev/zero) | head -1   # 413
curl -si -X POST localhost:3000/api/admin/uploads/presign -H "origin: $APP_URL" -H 'content-type: text/plain' -d x | head -1                                   # 415 or 400
npx vitest run --project unit tests/unit/guards.test.ts tests/unit/mutation-handlers-guarded.test.ts
npx tsc --noEmit && npm run lint
```
Done when: the verifier passes, the three negative requests return 403/413/4xx, a handler without `guardMutation` fails the unit test, and the site's CSP on `/` is unchanged from the baseline.

---

### Sub-step 3.3 — Structured JSON logging with automatic PII/secret redaction

**Goal.** One logger with request correlation, deep key redaction, and value masking, so a log line can never carry a password, token, cookie, raw email or raw IP.

**Exact Tasks.**
1. `src/server/lib/logger.ts` (`server-only`):

```ts
import pino from 'pino';
import { getEnv } from '@/env';

const SENSITIVE_KEYS = ['password', 'passwordHash', 'token', 'turnstileToken', 'secret', 'apiKey', 'authorization', 'cookie',
  'set-cookie', 'email', 'fullName', 'name', 'phone', 'ip', 'message', 'projectBrief', 'internalNotes', 'totpCode', 'mfaSecret'] as const;
const PREFIXES = ['', '*.', '*.*.', '*.*.*.'] as const;     // pino's * matches exactly one level
export const REDACT_PATHS = [
  ...PREFIXES.flatMap((p) => SENSITIVE_KEYS.map((k) => `${p}${k}`)),
  'req.headers.cookie', 'req.headers.authorization', 'headers.cookie', 'headers.authorization',
];

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
export const maskString = (s: string) => s.replace(EMAIL, '[email]').replace(IPV4, '[ip]');

export const logger = pino({
  level: getEnv().LOG_LEVEL,
  base: { service: 'savriol', env: getEnv().APP_ENV },
  redact: { paths: REDACT_PATHS, censor: '[redacted]' },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { log: (obj) => JSON.parse(maskString(JSON.stringify(obj))) as Record<string, unknown> },   // belt and braces on values
  hooks: { logMethod(args, method) { if (typeof args[0] === 'string') args[0] = maskString(args[0]); else if (typeof args[1] === 'string') args[1] = maskString(args[1]); method.apply(this, args as never); } },
});

export function child(requestId: string | null | undefined) { return requestId ? logger.child({ requestId }) : logger; }
```
   - **Verify** that `formatters.log` and `hooks.logMethod` behave as shown in the installed pino (`formatters.log` receives the merging object; fix the typing rather than casting through `any`); that `pino` runs in the Next.js 16 server runtime (it is in Next's default external-package list; if the build bundles it, add it to `serverExternalPackages`); and that output is JSON lines on stdout with **no transport** (no `pino-pretty` in production).
   - The key `name` is redacted by design (a person's name); do not log web-vitals or product names under `name`; use `metric` or `title`.
2. `src/server/lib/request-context.ts`: `AsyncLocalStorage<{ requestId: string }>`; `withRequestContext(requestId, fn)` and `getLog()` returning the child logger for the current request. Route Handlers and Server Actions wrap their body with it, taking `x-request-id` from the request headers (set by the proxy in 2.4).
3. Replace every `console.*` in `src/server/**` and `app/api/**` (there should be none after 0.2's lint rule) and add the missing log calls: `getLog().warn({ code, errorName }, 'inquiry rejected')` in `fail` paths (the **cause's name**, not its message), `error` for `INTERNAL_ERROR` with `errorName` and `requestId`, `info` for `auth.login`/`auth.logout` with `adminId` only. Extend `fail()`/`jsonError()` callers so a thrown non-`AppError` is logged once at `error` level with `errorName` and the redacted `cause` chain summary.
4. `tests/unit/logger.test.ts`: write to a captured destination and assert that logging `{ email, nested: { token, cookie, deeper: { password } }, headers: { cookie, authorization } }` yields `[redacted]` for all of them at depths 0 to 3; that a free-text message containing `ada@example.com` and `203.0.113.7` is masked to `[email]`/`[ip]`; that `child(requestId)` stamps `requestId`; and a snapshot test that the **keys** of an inquiry-created log line are exactly the expected set.
5. Commit: `feat(observability): add redacting structured logger with request correlation`.

**Constraints & Guardrails.**
- Log ids, codes, counts, durations and error **names**. Never bodies, messages, recipients, tokens or cookie values.
- Never log the `Error.message` of a driver/provider error (it can carry hostnames, usernames, SQL).
- No transport, no file, no console pretty-printing in production; no new dependency beyond pino.
- Do not log at `debug` in production by default (`LOG_LEVEL=info`).

**Verification Command & Done Criteria.**
```bash
npx vitest run --project unit tests/unit/logger.test.ts
npm run test:int -- logging        # drive login failure, inquiry rejection and an INTERNAL_ERROR through the real handlers; capture stdout;
                                   #  assert the captured text contains no '@', no dotted-quad, no password/token/cookie value, and every line parses as JSON with a requestId
grep -rn "console\." src/server app/api | wc -l                          # 0
npx tsc --noEmit && npm run lint && npm run build
```
Done when: the redaction cases pass at every depth, the captured integration output is clean, and each request's lines share one `requestId`.

---

### Sub-step 3.4 — External API resilience and verified webhook handler

**Goal.** Bounded timeouts and retries for outbound calls that are safe to repeat, and a Resend webhook that verifies the signature before it parses, de-duplicates deliveries and records status.

**Exact Tasks.**
1. `src/server/lib/resilience.ts` (`server-only`):
   - `fetchWithResilience(url, init, { timeoutMs, retries, baseDelayMs = 200, maxDelayMs = 2000, retryOn })`: each attempt gets its own `AbortSignal.timeout(timeoutMs)` merged with any caller signal (`AbortSignal.any`); **full-jitter** backoff `random() * min(maxDelayMs, baseDelayMs * 2^(attempt-1))`; retries only when `retryOn` says so (default: network error, timeout, 408/425/429/500/502/503/504) **and** the request is idempotent: a `GET`/`HEAD`, or a request that carries an idempotency key. A non-idempotent request is attempted once. Never retry after the caller's signal aborted.
   - `withRetry(fn, opts)` for SDK calls that are not `fetch` (Resend, S3): same policy, with an explicit `idempotent: true` or `idempotencyKey` required by the type so a repeat is always declared safe.
   - A small `CircuitBreaker` (closed → open after 5 consecutive failures → half-open after 30 s → closed on success) per provider name, so a dead provider fails fast instead of stacking timeouts. One failed call counts once, however many retries it used.
   - Policies: Turnstile (3.5 s, **no retry**: tokens are single-use), Resend (3.5 s, up to 2 retries, only with the stable idempotency key from 2.3), R2 head/range reads (5 s, 2 retries; they are idempotent), R2 delete (idempotent, 2 retries); presigning is local computation (no network).
   - Rewire the 2.2 Turnstile call, the 2.3 sender and the 2.6 storage calls through it; keep behavior identical otherwise. `CircuitOpenError` maps to `EXTERNAL_SERVICE_ERROR` (503).
2. **Migration** (additive): `webhook_events` (`provider text`, `event_id text`, `event_type text`, `received_at timestamptz default now()`, primary key `(provider, event_id)`); RLS enabled and forced; `app_worker` gets `SELECT, INSERT` with policy `USING/WITH CHECK (true)`; no other role has access.
3. `app/api/webhooks/resend/route.ts` (`POST`, `runtime = 'nodejs'`, **no** Origin guard: it authenticates by signature):
   1. Read the **raw** body with `await request.text()` (never `request.json()` first), capped at 64 KB (reject larger with `413`).
   2. Verify with the `svix` package: `new Webhook(RESEND_WEBHOOK_SECRET).verify(rawBody, { 'svix-id', 'svix-timestamp', 'svix-signature' })`. This checks the HMAC (`v1,<base64>` over `${id}.${timestamp}.${body}`) in constant time and rejects timestamps outside a 5-minute tolerance (replay window). On any failure return `400` with an empty body and log only `{ reason: 'invalid-signature' }`. **Verify** the exact `verify` signature and that the secret includes the `whsec_` prefix handling in the installed `svix` version.
   4. Only after verification, parse with a strict Zod schema (`type` in `email.delivered | email.bounced | email.complained | email.delivery_delayed | email.sent`, `data.email_id`, `data.tags`).
   5. De-duplicate: `INSERT INTO webhook_events … ON CONFLICT DO NOTHING RETURNING event_id` as `app_worker`; zero rows means a replay → return `200` without side effects.
   6. Map `email.delivered → delivered`, `email.bounced → bounced`, `email.complained → complained`; find the inquiry by the stored `client_email_id`/`founder_email_id` (set in 2.3), update only the matching status column, and write `audit_logs` (`actor_type='webhook'`, `action='email.<status>'`, `resource_id=<inquiry id>`, `metadata` with the event type only). An unknown email id returns `200` (acknowledge, nothing to update) so the provider does not retry forever.
   7. Respond `200` quickly with an empty body and `Cache-Control: no-store`. A bounce or complaint also logs at `warn` with ids only.
4. Commit: `feat(webhooks): add resilient outbound calls and verified, deduplicated Resend webhook`.

**Constraints & Guardrails.**
- **Verify first, parse second, act third.** Never trust or parse an unverified body. Never echo any part of the payload or an error detail.
- Never retry a non-idempotent call. Never let retries multiply provider load: the circuit breaker is mandatory.
- The webhook uses `app_worker` only; it can set email status columns and nothing else.
- A webhook secret must come from `RESEND_WEBHOOK_SECRET`, never the repository.

**Verification Command & Done Criteria.**
```bash
npx vitest run --project unit tests/unit/resilience.test.ts
#  retry stops at `retries`; delays within [0, maxDelayMs]; non-idempotent never retried; breaker opens after 5, half-opens after 30 s (fake timers), closes on success; caller abort respected
npm run test:int -- webhook
#  valid signature -> 200 and status updated; tampered body -> 400; wrong secret -> 400; timestamp 6 minutes old -> 400 (replay window);
#  same svix-id twice -> second is 200 with no second audit row; unknown email id -> 200, no change; oversize body -> 413; non-POST -> 405
#  a body that would be valid JSON but has no signature is never parsed (spy on JSON.parse / the Zod schema: not called)
npx tsc --noEmit && npm run lint && npm run build
```
Done when: signature, replay-window, duplicate and oversize cases pass, the breaker and retry bounds are proven with fake timers, and no response or log line contains payload content.

---

### Sub-step 3.5 — Error tracking and production telemetry hooks

**Goal.** Next.js 16 instrumentation that reports unhandled server errors through a provider-neutral hook, with Sentry wired and scrubbed, and a guarantee that a missing DSN changes nothing.

**Exact Tasks.**
1. `src/instrumentation.ts` (at the project root or `src/`, whichever the audit says Next.js loads):

```ts
import type { Instrumentation } from 'next';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') await import('./instrumentation-node');
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { reportError } = await import('@/server/lib/error-reporting');
  await reportError(err, { path: request.path, method: request.method, routeKind: context.routeType, routePath: context.routePath });
};
```
   **Verify** the `Instrumentation.onRequestError` type and the shape of `request`/`context` in the installed Next.js 16; `process.env` is allowed in this file (add it to the lint allow-list with the reason).
2. `src/server/lib/error-reporting.ts` (`server-only`): `reportError(error, meta)` always logs through the redacting logger (`errorName`, `routePath`, `requestId`, no message) and, **only when `SENTRY_DSN` is set**, forwards to Sentry via `@sentry/nextjs` (`Sentry.captureRequestError`/`captureException`) using the scrubbed config below. With no DSN it is a no-op beyond the log: a test proves the build and runtime work without it.
3. `src/instrumentation-node.ts`: `Sentry.init({ dsn, environment: APP_ENV, release: process.env.VERCEL_GIT_COMMIT_SHA, sendDefaultPii: false, tracesSampleRate: 0.05, beforeSend, beforeBreadcrumb })` guarded by the DSN. `beforeSend(event)`: delete `event.request.cookies` and `event.request.data`; keep only an allow-list of request headers (`user-agent`, `x-request-id`, `content-type`); drop `event.user`; run `maskString` over `event.message`, every `exception.values[].value` and every breadcrumb message; tag `request_id` from the header; never send query strings. `beforeBreadcrumb` drops `console` and `fetch` breadcrumbs whose URL has a query string. **Server-side only**: do not add the client SDK in this plan (it would require CSP `connect-src` and a script); if later wanted, it is a separate, CSP-reviewed step.
4. A development-only trigger route is **not** added; instead a unit test calls `beforeSend` with a hostile event (cookies, an `Authorization` header, an email and an IP inside a message, a `user` object) and asserts the scrubbed result.
5. Commit: `feat(observability): add instrumentation hook with scrubbed, optional error tracking`.

**Constraints & Guardrails.**
- No vendor is required to run the site. No PII in any reported event. `sendDefaultPii: false`.
- Do not enable `productionBrowserSourceMaps`. If source-map upload is wanted, do it in CI with `hideSourceMaps`-style settings, not by shipping maps.
- Do not change the existing CSP.
- **Verify** `@sentry/nextjs` compatibility with the installed Next.js 16 and its `withSentryConfig` expectations; if wrapping `next.config` is required and risks the existing config, skip the wrapper and use the manual `register()` path above, and record the choice.

**Verification Command & Done Criteria.**
```bash
npx vitest run --project unit tests/unit/sentry-scrub.test.ts tests/unit/error-reporting.test.ts
#  hostile event scrubbed; no DSN -> reportError only logs and resolves; reportError never throws
npm run build && npm run start &  sleep 4
curl -s localhost:3000/api/health >/dev/null && echo "boots without SENTRY_DSN"
SENTRY_DSN=http://public@localhost:9/1 npm run start &  sleep 4; curl -s localhost:3000/api/health >/dev/null && echo "boots with an unreachable DSN"   # reporting failure never breaks a request
npx tsc --noEmit && npm run lint
```
Done when: the site boots with and without a DSN, an unreachable DSN never fails a request, and the scrub test proves no cookie, header secret, email or IP survives.

---

### Gate 3 — Quality checkpoint

**Automated gate commands.**
```bash
docker compose -f docker-compose.test.yml up -d --wait
npx tsc --noEmit && npm run lint && npm run check:server-only && npm run build
npm run test:unit && npm run test:int
node scripts/verify-csp.mjs http://localhost:3000
npm audit --audit-level=high
grep -rn "console\." src/server app/api | wc -l                               # 0
```

**Manual human verification checklist.**
- [ ] Submit the form four times in ten minutes from one browser: the fourth shows "Try again in N seconds"; the response of a direct request has `Retry-After`.
- [ ] Stop the Redis container: the admin login now fails with a 503-style message (closed), and a public inquiry still works (fallback). Start it again.
- [ ] A forged request from another origin (use `curl -H 'origin: https://evil.example'`) to an admin route is refused.
- [ ] Trigger one deliberate failure (invalid login) and read the terminal output: JSON lines, a `requestId`, no email, no IP, no password.
- [ ] Send a test webhook from the Resend dashboard (or the integration fixture) and see the delivery status change on the lead; resend the same event: nothing changes twice.
- [ ] With and without `SENTRY_DSN`, the site boots; with it, a forced server error appears in Sentry without cookies or email.
- [ ] The CSP check passes and the response headers on `/` are unchanged from the baseline.
- [ ] `docs/BACKEND_PROGRESS.md` shows 3.1–3.5 ticked.

---

## Phase 4 — Automated Testing, Genuine RLS Verification & Production Launch

### Sub-step 4.1 — Unit and service integration test suite (Vitest, real services)

**Goal.** Fast unit tests for pure logic, and integration tests against **real** PostgreSQL and **real** Redis (no mocks for anything involving the database, sessions or Redis), with the whole harness started by one command.

**Exact Tasks.**
1. Test projects in `vitest.config.ts` (extend the 0.4 file):

```ts
export default defineConfig({
  test: {
    projects: [
      { resolve: { alias: appAliases }, test: { name: 'unit', environment: 'node', include: ['tests/unit/**/*.test.ts'], env: testEnv } },
      {
        resolve: { alias: appAliases },
        test: {
          name: 'integration', environment: 'node', include: ['tests/integration/**/*.test.ts'],
          globalSetup: ['tests/integration/setup/global.ts'], env: testEnv,
          hookTimeout: 120_000, testTimeout: 60_000,
          pool: 'forks', maxWorkers: 1, fileParallelism: false,       // one file at a time against shared containers
        },
      },
    ],
    coverage: { provider: 'v8', include: ['src/server/**', 'src/shared/**'], thresholds: { lines: 90 } },
  },
});
```
   where `appAliases` maps `@/` to the source root and `server-only` to an empty stub, and `testEnv` provides every variable `getEnv()` requires (fake values, `APP_ENV: 'test'`, `EMAIL_TRANSPORT: 'dry-run'`, `TURNSTILE_ALLOW_TEST_KEYS: '1'`). **Verify** Vitest's `projects` option and the single-fork configuration in the installed version (older `poolOptions` names were removed in newer majors).
2. `tests/integration/setup/postgres.ts`: start `postgres:17-alpine` with Testcontainers (`@testcontainers/postgresql`), pinned **by digest** (`postgres:17-alpine@sha256:…`; record the digests with `docker pull` + `docker inspect --format '{{index .RepoDigests 0}}'`). **As the container superuser, for setup only**: create the owner role (`savriol_owner`, `LOGIN CREATEROLE`) and the database owned by it; create the four runtime roles with the 1.3 attributes and random passwords; then close the superuser connection. Run the project migrations as the owner (`drizzle-orm/node-postgres/migrator` on `./drizzle`). Export the connection strings for owner and each runtime role through Vitest `provide`/`inject`. **Integration assertions never use the superuser connection, and never the owner except for fixtures and cleanup.** Because migration 0001's guard requires the roles to exist first, the harness provisions roles before migrating (mirrors production).
3. `tests/integration/setup/redis.ts`: `redis:7` plus `hiett/serverless-redis-http` (SRH) on one Testcontainers network (alias `redis`), SRH env `SRH_MODE=env`, `SRH_TOKEN=<random>`, `SRH_CONNECTION_STRING=redis://redis:6379`; both images pinned by digest. Provide `{ url, token }` for `@upstash/redis`.
4. `tests/integration/setup/global.ts`: start both in parallel, `provide` the URLs, and stop both in teardown. Export `asRole(role, fn)` helpers in `tests/integration/setup/db.ts` that open a **direct `pg` client as that role** (no `SET ROLE`).
5. Unit tests (`tests/unit/**`), one file per area, each asserting allowed **and** denied cases:
   - `validators.test.ts` (2.1), `errors.test.ts` (0.4), `anti-spam.test.ts`, `idempotency-hash.test.ts`, `turnstile.test.ts` (undici `MockAgent`; the network is mocked, the decision logic is real), `email-client.test.ts`, `magic-bytes.test.ts`, `memory-limiter.test.ts`, `resilience.test.ts` (fake timers), `logger.test.ts`, `sentry-scrub.test.ts`, `guards.test.ts`, `env.test.ts` (every production refine in 0.3), `migrations-expand-only.test.ts` (1.4), `password.test.ts` (hash is `$argon2id$`, verify ok/ko, dummy-hash path), `session-math.test.ts` (idle/absolute/rotation boundaries with an injected clock), `seed-mapping.test.ts`.
6. Integration tests (`tests/integration/**`), real Postgres/Redis:
   - `inquiry.test.ts`: five parallel `createInquiry` with one key and one body → one `inquiries` row, one audit row, the same `referenceCode` in all five results; same key with a different body → `CONFLICT`; a throwing audit insert (inject through a test-only wrapper around the transaction callback) → no inquiry, no key persisted; reference-code collision retry.
   - `ratelimit.test.ts` (3.1 cases), `auth.test.ts` (2.4 cases), `admin.test.ts` (2.5 cases), `email.test.ts`, `webhook.test.ts`, `media.test.ts`, `logging.test.ts`.
   - `session.test.ts`: create → validate → rotate (old token dead, new token live) → revoke → `revokeAllForUser`; idle and absolute expiry with a clock fake injected at the service boundary; a session belonging to a deactivated user fails.
   - `outbox-like` concurrency check for the email dispatcher: two parallel `dispatchInquiryEmails` for one inquiry send each email once (idempotency key + status check).
7. Scripts: `"test:unit": "vitest run --project unit"`, `"test:int": "vitest run --project integration"`, `"test": "npm run test:unit && npm run test:int"`, `"test:coverage": "vitest run --coverage"`.
8. Commit: `test: add vitest projects and a real postgres/redis harness with unit and integration suites`.

**Constraints & Guardrails.**
- No mocks for the database, Redis, sessions or RLS. The only network mock is the Turnstile/Resend HTTP layer, and the decision logic around it is real.
- No test connects as a superuser for an assertion. No test depends on another test's rows: every file seeds and cleans its own, with unique keys.
- Pin container images by digest; no `:latest`.
- Never run a test against a remote database: the harness refuses a non-local host (assert in `global.ts`).

**Verification Command & Done Criteria.**
```bash
npm run test:unit                       # all pass
npm run test:int                        # all pass; first run pulls images
npm run test:int && npm run test:int && npm run test:int      # three consecutive runs, zero flakes
npx vitest run --coverage               # src/server/** and src/shared/** >= 90% lines
docker ps -a --filter 'label=org.testcontainers' --format '{{.ID}}' | wc -l   # 0 left behind after the run
npx tsc --noEmit && npm run lint
```
Done when: three consecutive integration runs pass, coverage meets the bar, and no container is left running.

---

### Sub-step 4.2 — Genuine PostgreSQL RLS isolation tests (real roles, allowed AND denied)

**Goal.** Prove each runtime role can do exactly what it needs and nothing more, using direct logins as the real non-privileged roles, and prove each denial would **fail loudly** if its policy were loosened.

**Exact Tasks.**
1. `tests/integration/rls-anonymous.test.ts`. Seed through the owner (setup only): one published project, one draft, one project with `published_at` in the future, one inquiry, one `admin:` and one `public:` idempotency key. Connect directly as `app_anonymous`. Each test runs inside `BEGIN … ROLLBACK`. Every denial asserts the **SQLSTATE and the message class** (`42501` plus `permission denied for table` for a missing privilege, or `new row violates row-level security policy` for a `WITH CHECK`), never just "any error".
   - **Allowed:** `select` projects → exactly the one published, already-published row; insert an inquiry with the allowed columns (no `RETURNING`) → 1 row; insert an audit row with `actor_type='public'` → 1 row; insert/select/update a `public:inquiry` idempotency key → ok.
   - **Denied:** `select … from inquiries` → `42501` (no privilege); `insert … returning id` on inquiries → `42501`; insert an inquiry naming `status` (column not granted) → `42501`; insert with `internal_notes` set → `42501`; `update`/`delete` on `inquiries`, `projects`, `audit_logs` → `42501`; select the draft or the future-dated project by slug → 0 rows; select `admin:` keys → 0 rows; insert a `admin:x` key → `42501` (RLS); insert an audit row with `actor_type='admin'` → `42501`; `select` from `admin_users`, `admin_sessions` → `42501`; `select * from audit_logs` → `42501`; `SET ROLE app_admin` → `42501`; `set_config('role','app_admin',true)` followed by a query still runs as `app_anonymous`.
2. `tests/integration/rls-authenticated.test.ts`: **allowed:** select a user by email (only granted columns), insert a session, select a session by hash, update `last_login_at` for its own id (with `app.admin_id` set), revoke a session (`update`), insert an audit row `auth.login`. **Denied:** any access to `inquiries`/`projects`/`idempotency_keys` → `42501`; `select created_at from admin_users` (a column outside the granted list `id, email, password_hash, full_name, role, mfa_enabled, mfa_secret_encrypted, is_active, last_login_at`) → `42501`; update another user's `last_login_at` → 0 rows; update `password_hash` or `role` → `42501`; insert/delete `admin_users` → `42501`; `delete` a **recent** session → 0 rows (the policy only allows old ones); audit insert with `action` not starting `auth.` → `42501`.
3. `tests/integration/rls-admin.test.ts`, with claims set the way `withDbRole` sets them (`select set_config('app.admin_id', $1, true), set_config('app.admin_role', $2, true)`): **allowed (editor):** read all projects including drafts; update a project; read all inquiries; update `status`/`internal_notes`; insert an audit row whose `actor_id` equals the claim; read own `admin_users` row. **Allowed (owner):** also delete a project and an inquiry; read all `admin_users` and the audit log. **Denied:** with **no** claims set, every read/write on `projects` and `inquiries` → 0 rows or `42501` (a claim-less admin connection is useless); editor `delete from projects` → 0 rows; editor `select from audit_logs` → 0 rows; audit insert with a different `actor_id` → `42501`; audit insert as `actor_type='system'` → `42501`; **`update audit_logs` and `delete from audit_logs` → `42501` (no privilege)**; update `inquiries.full_name` or `email` → `42501` (column grant); `select password_hash from admin_users` → `42501`; `select token_hash from admin_sessions` → `42501`; `public:` idempotency scope → 0 rows / `42501`.
4. `tests/integration/rls-worker.test.ts`: **allowed:** read inquiries (granted columns), update the email-status columns, insert `webhook_events`, insert audit rows `system`/`webhook`. **Denied:** update `inquiries.status` → `42501`; read `internal_notes` → `42501`; delete inquiries → `42501`; update projects → `42501`; audit `admin` actor → `42501`; any `admin_users`/`admin_sessions` access → `42501`.
5. `tests/integration/audit-immutability.test.ts`: as the **owner** (who holds every privilege) `UPDATE`, `DELETE` and `TRUNCATE` on `audit_logs` each fail with `P0001` and message `audit_logs is append-only` (the trigger layer), inside `BEGIN … ROLLBACK` so nothing persists.
6. `tests/integration/rls-structure.test.ts`: every `public` table has `relrowsecurity` and `relforcerowsecurity`; no runtime role is `rolsuper`, `rolbypassrls`, `rolcreaterole`, `rolcreatedb`, or inherits another role; no role is a member of another role (`pg_auth_members` has no row for the four); `has_table_privilege` matrix equals the expected table; `pg_policies` count equals the count recorded in 1.3.
7. `tests/integration/pooling-isolation.test.ts`: 30 concurrent transactions over a **3-connection pool**, alternating `app_admin` (with claims) and `app_anonymous`, each reading `inquiries`: every anonymous attempt is `42501`, every admin attempt sees all rows, and each connection returns to its pool with **empty** `app.admin_id`/`app.admin_role` (read `current_setting(..., true)` at the start of the next transaction on that connection). Then repeat the claims check through a **PgBouncer** container in transaction mode (`edoburu/pgbouncer`, pinned by digest, `POOL_MODE=transaction`) to prove transaction-local `set_config` does not leak across clients under pooling.
8. **Mutation proof (mandatory).** Add `scripts/rls-mutation-drill.ts` which, per policy listed in a table in the script, applies a loosening statement to a **fresh** container (for example `ALTER POLICY projects_anon_select ON projects USING (true)`, `GRANT SELECT ON inquiries TO app_anonymous` plus a permissive policy, `GRANT UPDATE ON audit_logs TO app_admin`, `DROP TRIGGER audit_logs_no_update_delete`, `ALTER ROLE app_anonymous BYPASSRLS`, `GRANT app_admin TO app_anonymous`), runs the RLS test files, and asserts that **at least one specific test fails** (the matching test name is in the table). The script prints a matrix `mutation → failing tests` and exits 1 if any mutation leaves the suite green. Never commit a loosened migration.
9. Commit: `test(rls): prove role boundaries with real logins, audit immutability, pooling isolation and a mutation drill`.

**Constraints & Guardrails.**
- Direct logins as `app_*` roles only. No superuser, no owner for assertions, no `SET ROLE`.
- Each denied test asserts the exact SQLSTATE and message class. A test that passes on "any error" is a defect.
- Mutations run only on throwaway containers and are never committed.

**Verification Command & Done Criteria.**
```bash
npm run test:int -- rls                                  # all pass
npx tsx scripts/rls-mutation-drill.ts                    # prints the mutation -> failing-test matrix; exit 0 only when EVERY mutation is caught
npm run test:int -- rls && npm run test:int -- rls && npm run test:int -- rls    # no flakes
npx tsc --noEmit && npm run lint
```
Done when: every denied path is asserted with its exact code, the mutation drill catches all listed mutations, and the pooling test passes through plain `pg` and through PgBouncer in transaction mode.

---

### Sub-step 4.3 — End-to-end Playwright backend and security verification

**Goal.** The full stack behaves correctly through a real browser against a **production build** with real services, with no network call to Turnstile, Resend or R2.

**Exact Tasks.**
1. `docker-compose.test.yml` (extend 1.1): `postgres:17-alpine`, `redis:7`, `hiett/serverless-redis-http` (images pinned by digest), plus a MinIO container as the S3-compatible stand-in for R2 (bucket `savriol-e2e`, CORS allowing `http://localhost:3000` `PUT`). `.env.test` (committed, fake values only): `APP_ENV=test`, `APP_URL=http://localhost:3000`, `TURNSTILE_ALLOW_TEST_KEYS=1` with Cloudflare's published always-pass secret `1x0000000000000000000000000000000AA` and site key `1x00000000000000000000AA`, `EMAIL_TRANSPORT=dry-run`, the four database URLs, SRH URL/token, MinIO as `R2_*`.
2. `scripts/e2e-prepare.ts` (run before the suite; refuses any non-local host): provision roles, migrate as the owner, seed projects, and create two admins through the real hashing code (an `owner` and an `editor`) with known test passwords, plus one **non-admin-looking** deactivated user.
3. `playwright.config.ts`: `testDir: 'tests/e2e'`, `testMatch: '**/*.spec.ts'` (so Vitest files in neighboring folders are never picked up), `webServer: { command: 'npm run build && npm run start', url: 'http://localhost:3000/api/health', env: loaded from .env.test, reuseExistingServer: false, timeout: 240_000 }`, `retries: 0`, `trace: 'off'` (traces only on failure in CI), projects for Desktop Chrome and Pixel 7. Add `"test:e2e": "playwright test tests/e2e"`.
4. `tests/e2e/backend.spec.ts` with these tests (each isolated; unique emails and idempotency keys):
   1. **Lead submission:** open the form, fill every field, submit → success state with a reference code matching `^SV-[0-9A-HJKMNP-TV-Z]{8}$`; query the DB through an **owner helper** that exists only in the test file → exactly one inquiry with `status='new'` and an `ip_hash` that is 64 hex characters and is **not** the raw IP; `.test-emails/outbox.jsonl` has two lines (client and founder) within 10 s.
   2. **Double submit:** click submit twice quickly → one inquiry, the same reference code shown.
   3. **Honeypot:** set the hidden field through `page.evaluate`, submit → a generic failure message, DB count unchanged, and the message does not contain the word "honeypot" or the field name.
   4. **Too fast:** submit within one second of load → failure, no row.
   5. **Rate limit:** submit the form 4 times in a row with new idempotency keys from one browser context → the 4th shows the existing rate-limit message with a retry time; the DB has exactly 3 new inquiries.
   6. **Admin denial:** `GET /admin` unauthenticated → ends at `/admin/login`; `fetch('/api/admin/leads')` → `401`; a forged-Origin `POST` to `/api/admin/uploads/presign` → `403`; the deactivated user cannot sign in (generic error).
   7. **Admin happy path:** sign in as the editor → open the lead created in test 1 → change status `new → reviewing` → the list shows `reviewing`; add a note; publish a draft project → the public portfolio page now lists it **without** a manual cache purge; unpublish → it disappears; sign out → the old cookie is rejected (re-request an admin page → login).
   8. **RBAC:** the editor cannot delete a project (the UI action is refused with a forbidden message, the DB row remains); the owner can.
   9. **Headers and cookies:** the session cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`; the response to `/` carries the baseline security headers; the CSP on the form route allows `challenges.cloudflare.com` and the CSP on `/` does not.
   10. **No leakage:** a request to a missing project slug returns a real `404`; an API error body never contains `stack`, `at `, `SELECT`, `postgres`, or a file path.
   11. **Visual:** the public form looks identical to the 0.1 baseline screenshot before any interaction (reduced motion, masked clock, full page).
5. CI-style snapshot rule: baseline screenshots must be generated **in the same environment CI uses** (the official Playwright Ubuntu image pinned to the installed Playwright version), never on a developer laptop; document the command (`docker run --rm -v $PWD:/work -w /work mcr.microsoft.com/playwright:v<version>-noble npx playwright test --update-snapshots`) in `docs/BACKEND_AUDIT.md`.
6. Commit: `test(e2e): cover intake, spam, rate limit, admin denial and admin flows end to end`.

**Constraints & Guardrails.**
- No call to Cloudflare, Resend or R2. The dry-run transport and test keys exist only because `APP_ENV=test`; a unit test already proves `getEnv()` rejects them under `APP_ENV=production`.
- The owner DB helper is test-only, never imported by application code (lint forbids importing `tests/**` from `src/**`).
- Do not weaken an assertion to make a flaky test pass; fix the wait (use web-first assertions, not sleeps).

**Verification Command & Done Criteria.**
```bash
docker compose -f docker-compose.test.yml up -d --wait
npx tsx scripts/e2e-prepare.ts
npm run test:e2e                                         # all pass, both projects
npm run test:e2e -- --repeat-each=3                      # no flakes
docker compose -f docker-compose.test.yml down -v
```
Done when: every scenario passes on both projects three times in a row, and the visual check is green in the CI image.

---

### Sub-step 4.4 — Hardened health endpoint and CI pipeline

**Goal.** A health endpoint that tells monitors what they need and an attacker nothing, and a pull-request pipeline that proves every layer before merge.

**Exact Tasks.**
1. `app/api/health/route.ts` (`GET`, `runtime='nodejs'`): runs the checks **in parallel**, each with a 2 s deadline: `select 1` through the anonymous pool (`pingDatabase`) and a Redis `PING`. The result is memoized for 5 s so anonymous callers cannot turn the probe into database load. **Public response:** `200 { "status": "ok" }` or `503 { "status": "degraded" }`, `Cache-Control: no-store`, nothing else. **With** `Authorization: Bearer <HEALTHCHECK_SECRET>` (compared through SHA-256 digests with `timingSafeEqual`): additionally `{ db: 'ok'|'fail', redis: 'ok'|'fail', dbLatencyMs, redisLatencyMs }`. Never a hostname, version, driver message, stack or connection detail; a failed check is logged by check name and error **name** only. Read `request.headers` **first**, before any I/O, so the route stays dynamic and the build never runs the checks. The route is excluded from rate limiting and from the admin redirect in `proxy.ts`.
2. Tests: unit (decision logic with injected checks: all ok, db fail, redis fail, both hung → 503 within ~2 s total, not 4 s; memoization; no leak of an error message into the body) and integration (real containers: ok; Redis stopped → 503 and authorized body shows `redis: fail`; database unreachable → 503; wrong bearer → minimal body).
3. `.github/workflows/backend-ci.yml`, `on: pull_request`, top-level `permissions: contents: read`, a `concurrency` group that cancels superseded runs, and **every `uses:` pinned to a full 40-character commit SHA** (look up the current release SHA of each action when writing the file, and add a unit test that fails on any unpinned `uses:`):

```yaml
name: backend
on: pull_request
permissions:
  contents: read
concurrency:
  group: backend-${{ github.ref }}
  cancel-in-progress: true

jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 25
    steps:
      - uses: actions/checkout@<FULL_SHA>        # pin: look up the current release
        with: { persist-credentials: false }
      - uses: actions/setup-node@<FULL_SHA>
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npx next typegen                     # PageProps/LayoutProps types are generated, a fresh checkout has none
      - run: npx tsc --noEmit
      - run: npm run lint
      - run: npm run check:server-only
      - run: npm run test:unit -- --coverage
      - run: npm audit --audit-level=high

  integration:
    runs-on: ubuntu-latest
    timeout-minutes: 25
    services:                                     # service containers (the harness also supports Testcontainers locally)
      postgres:
        image: postgres:17-alpine@sha256:<DIGEST>
        env: { POSTGRES_PASSWORD: ci-only, POSTGRES_DB: savriol }
        ports: ['5432:5432']
        options: >-
          --health-cmd "pg_isready -U postgres" --health-interval 5s --health-timeout 5s --health-retries 10
      redis:
        image: redis:7@sha256:<DIGEST>
        ports: ['6379:6379']
      srh:
        image: hiett/serverless-redis-http@sha256:<DIGEST>
        env: { SRH_MODE: env, SRH_TOKEN: ci-only-token-0000000000000000, SRH_CONNECTION_STRING: 'redis://redis:6379' }
        ports: ['8079:80']
    steps:
      - uses: actions/checkout@<FULL_SHA>
        with: { persist-credentials: false }
      - uses: actions/setup-node@<FULL_SHA>
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run test:int -- --reporter=default --reporter=junit --outputFile.junit=reports/integration.xml
        env: { TEST_INFRA: external }              # the harness uses the service containers above instead of starting its own
      - if: failure()
        uses: actions/upload-artifact@<FULL_SHA>
        with: { name: integration-reports, path: reports, if-no-files-found: ignore }

  build-and-e2e:
    needs: [verify]
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@<FULL_SHA>
        with: { persist-credentials: false }
      - uses: actions/setup-node@<FULL_SHA>
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npx next typegen && npm run build
        env: { }                                   # fake values from .env.test only; no production secret exists in this workflow
      - run: docker compose -f docker-compose.test.yml up -d --wait
      - run: npx playwright install --with-deps chromium
      - run: npx tsx scripts/e2e-prepare.ts
      - run: npm run test:e2e
      - if: failure()
        uses: actions/upload-artifact@<FULL_SHA>
        with: { name: e2e-traces, path: |
                  playwright-report
                  test-results
                if-no-files-found: ignore }
      - run: node scripts/verify-csp.mjs http://localhost:3000
```
   `<FULL_SHA>` and `<DIGEST>` are the **only** placeholders in this document. Claude Code must resolve every one from its live source (the action's latest release commit; `docker inspect` of the pulled image) **before committing**; the workflow guard test fails the build on any `uses:` that is not a 40-character SHA, and a second assertion fails on any literal `<` placeholder left in a workflow.
   Rules: **no repository or production secret is referenced** (a unit test scans every workflow for `secrets.` and for `pull_request_target` and fails on either); Turnstile test keys and dry-run email come from `.env.test`; `persist-credentials: false` on every checkout; traces and JUnit reports upload only on failure; the Playwright browser is installed with the version-pinned `@playwright/test`. Keep this workflow **non-overlapping** with any existing workflow the 0.1 audit found: if a `quality` workflow already runs tsc/lint/unit/build, remove those steps here and keep only what it lacks, and say so in the workflow header comment.
4. Commit: `feat(ops): add hardened health endpoint` and `ci: add backend verification pipeline` (two commits).

**Constraints & Guardrails.**
- The health endpoint must never expose topology, versions, hostnames or error text, to anyone, authenticated or not (the bearer reveals **status and latency** only).
- No secret in CI. No `pull_request_target`. All actions SHA-pinned.
- Do not add `continue-on-error` to any step; a red step is a red PR.
- **Verify** that service containers on `ubuntu-latest` can resolve each other by service id (`redis` for SRH) and that the harness's `TEST_INFRA=external` path connects as the same roles.

**Verification Command & Done Criteria.**
```bash
curl -s localhost:3000/api/health                                          # {"status":"ok"}
curl -s -H "Authorization: Bearer $HEALTHCHECK_SECRET" localhost:3000/api/health   # adds db, redis and latencies, nothing else
curl -s -o /dev/null -w "%{http_code}\n" -X POST localhost:3000/api/health         # 405
docker stop savriol-redis && sleep 6 && curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/api/health   # 503
npx vitest run --project unit tests/unit/workflows.test.ts                 # SHA-pinned actions, read-only token, no secrets, no pull_request_target
node -e "require('fs').readdirSync('.github/workflows').forEach(f=>require('js-yaml').load(require('fs').readFileSync('.github/workflows/'+f,'utf8')))" && echo "yaml ok"
npx tsc --noEmit && npm run lint
```
Done when: the four health responses behave as listed, the workflow guard test passes, and — after you open a pull request — all three jobs are green on GitHub (a workflow that triggers on `pull_request` cannot be proven until a PR exists).

---

### Sub-step 4.5 — Backup/restore verification and zero-downtime launch runbook

**Goal.** Prove the data can be restored (not merely that backups exist) and write the launch runbook with a tested way back.

**Exact Tasks.**
1. `scripts/db-checksum.ts` (owner, unpooled, read-only): in one `READ ONLY` `REPEATABLE READ` transaction with `timezone='UTC'`, print for `projects`, `inquiries` and `audit_logs`: the row count, the number of rows hashed, and an md5 of `row_to_json` text ordered by primary key over the newest 10,000 rows, plus an `overall` md5. Support `--before <ISO time>` (only rows created before that instant, so a restore compared with a live database ignores traffic in the gap) and `--json`. It **refuses a role that cannot bypass RLS** (it would read zero rows), warns when every table is empty (the md5 of nothing matches any other nothing), and prints only the host, counts and md5 values. Cover it with integration tests: stable on a second run and from a second connection; changes on any edited row, added row or one-character edit; `--before` ignores later rows; a transaction-mode check that only `SELECT`/`SET LOCAL`/`BEGIN READ ONLY`/`ROLLBACK` are sent.
2. `docs/LAUNCH_RUNBOOK.md` with **real values filled in** (names, never secrets) and every box either checked with its evidence or marked `N/A — reason`:
   - **Backup and PITR drill:** the provider's restore window for the plan in use (look it up; record plan and window), and the monthly drill: (a) `db:checksum --before T` on production (read-only) → save; (b) create a branch from production at `T` (5 minutes ago); (c) `db:checksum --before T` on the branch → must be identical; (d) delete the branch. A logical backup path: `pg_dump --format=custom --no-owner` with a `pg_dump` ≥ the server's major version, restored into a scratch database with `pg_restore --no-owner --exit-on-error`, then compared by checksum, policy count, grant count, trigger count and applied-migration count. Treat a dump as the most sensitive file you own (it holds personal data, password hashes and the TOTP ciphertext): encrypt before it leaves the machine, upload to a private bucket with a 30-day lifecycle rule, never commit. Record each drill in a log table (date, kind, counts, overall md5, result). A drill that was only rehearsed locally must say so.
   - **Production configuration checklist** (one table per provider, every variable of `.env.example` per environment, Preview using a **schema-only** database branch and Turnstile test keys only where `APP_ENV` allows them): hosting variables and Sensitive flags; database (roles created **before** migrations, pooled runtime URLs, unpooled owner URL only on a trusted machine or protected CI environment, protected production branch where the plan supports it); email (domain verified, SPF, DKIM, **DMARC at least `p=quarantine`**, webhook URL `https://<domain>/api/webhooks/resend` with `email.delivered`, `email.bounced`, `email.complained`, secret in `RESEND_WEBHOOK_SECRET`); Turnstile (hostnames, Managed/non-interactive mode, keys per environment); R2 (public media only, custom domain, `r2.dev` disabled, CORS `PUT` from `APP_URL`, bucket-scoped token); Upstash (region near the function region, eviction off, separate databases per environment); cron secret and schedule; uptime monitor on `/api/health`.
   - **DNS/email verification commands:** `dig +short TXT <domain>` (SPF), `dig +short TXT <selector>._domainkey.<domain>` (DKIM), `dig +short TXT _dmarc.<domain>`; and a real test message whose "Show original" says SPF, DKIM and DMARC all `PASS`.
   - **Secret rotation checklist:** a table of every secret (name, where it lives, what rotating it does, procedure, who): `ADMIN_SESSION_SECRET`, `ADMIN_MFA_ENCRYPTION_KEY` (**rotating it invalidates stored TOTP secrets: re-enroll**), `IP_HASH_PEPPER` (breaks continuity of stored hashes), each database role password (rotate in the provider, update the environment, redeploy, verify `/api/health`), `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `TURNSTILE_SECRET_KEY`, R2 token, Upstash token, `CRON_SECRET`, `HEALTHCHECK_SECRET`. Rotate all on any suspected leak and sign every admin out.
   - **Zero-downtime launch (a go-per-step protocol: no production action without an explicit "go <step>"):** 1 freeze (merge only the release branch; CI green on the merge commit); 2 snapshot (restore-point branch); 3 migrate (owner URL, trusted machine; roles first; `db:migrate`, `db:verify`, policy-count and `FORCE` probe queries); 4 seed (`db:seed` once, creating the first admin from `SEED_*`, then **delete those variables**); 5 deploy (previous deployment URL recorded as the rollback target); 6 smoke tests (health, readiness with bearer, one real inquiry → both emails → visible in `/admin/leads` → status change → publish and revert a trivial change → webhook updates delivery status → SPF/DKIM/DMARC pass → CSP verifier); 7 watch for 30 minutes (5xx rate, 429 rate, health, email status, no PII in logs); 8 rollback (symptom table: app problem → instant rollback of the deployment, data problem → restore from the snapshot **then** redeploy the previous app, note that a restore discards writes since the restore point); 9 cleanup after 7 stable days (delete the snapshot branch and any drill branches; remove temporary secrets).
   - **Follow-ups not built by this plan, stated plainly:** TOTP enrollment UI, a data-retention purge job (the lead retention period must be decided before launch), and the Sentry client SDK.
3. A doc-guard unit test `tests/unit/runbook.test.ts`: every checkbox is `[x]` with evidence or `N/A — reason` (≥ 25 characters), every variable in `.env.example` appears in the runbook table, no secret-looking string, and every file it cites exists.
4. Commit: `docs(ops): add backup/restore drill, checksum script and zero-downtime launch runbook`.

**Constraints & Guardrails.**
- This sub-step **writes** the runbook and the checksum tool; it does not touch production. Executing the runbook is a separate, owner-driven act with an explicit "go" per step.
- The checksum script is read-only by construction (one read-only transaction) and prints no row content.
- Never record a drill result you did not observe. A local rehearsal is labeled a local rehearsal.
- Do not store backups, dumps or `.env` files in the repository.

**Verification Command & Done Criteria.**
```bash
npm run test:int -- checksum                              # stable, change-sensitive, --before honored, read-only proven, RLS-bypass refusal, empty-table warning
# local logical drill, recorded in the runbook log:
npx tsx scripts/db-checksum.ts --before "$T" | tee source.txt
pg_dump --format=custom --no-owner "$DATABASE_URL_UNPOOLED" -f drill.dump
createdb scratch && pg_restore --no-owner --exit-on-error -d scratch drill.dump
DATABASE_URL_UNPOOLED="${DATABASE_URL_UNPOOLED%/*}/scratch" npx tsx scripts/db-checksum.ts --before "$T" | diff <(tail -n +2 source.txt) <(tail -n +2 /dev/stdin) && echo IDENTICAL
npx vitest run --project unit tests/unit/runbook.test.ts
npx tsc --noEmit && npm run lint
```
Done when: the local logical drill prints `IDENTICAL`, the runbook has every section above with its boxes checked-with-evidence or `N/A` with a reason, and the doc guard passes. The provider-side point-in-time drill and the launch steps themselves are recorded in the runbook's log by the owner, with timestamps, when they are actually run.

---

### Gate 4 — Quality checkpoint (release gate)

**Automated gate commands.**
```bash
npx next typegen && npx tsc --noEmit && npm run lint && npm run check:server-only && npm run build
npm run test:unit && npm run test:int                 # RLS (anonymous, authenticated, admin, worker), services, auth, rate limit, webhook, media
npx tsx scripts/rls-mutation-drill.ts                 # every loosened policy is caught by a named test
docker compose -f docker-compose.test.yml up -d --wait && npx tsx scripts/e2e-prepare.ts && npm run test:e2e
node scripts/verify-csp.mjs http://localhost:3000
npm audit --audit-level=high
curl -s https://<production-host>/api/health          # run only after the owner's "go 6"; expect {"status":"ok"}
```

**Manual human verification checklist.**
- [ ] Each RLS **denied** test was shown to fail when its policy was deliberately loosened (the mutation drill matrix is attached to the PR).
- [ ] CI passes on the merge commit, including the integration and end-to-end jobs.
- [ ] The backup drill is recorded in the runbook log with matching checksums; any step that was only a local rehearsal is labeled as one.
- [ ] Every item in `docs/LAUNCH_RUNBOOK.md` is configured or `N/A — reason`; the first admin exists, signed in, and has been told to enroll TOTP as soon as the follow-up exists; the `SEED_*` variables are deleted.
- [ ] Production smoke tests passed; production logs contain no personal data; the email queue (`pending`/`failed`) stays near zero; the 5xx and 429 rates are normal.
- [ ] Open decisions in Section 3 are decided and recorded, including **how long leads are kept**.
- [ ] `docs/BACKEND_PROGRESS.md` shows 0.1–4.5 ticked, with the commit for each.

---

# Section 3 — Cross-Cutting Hardening, Architectural Decisions & Pre-Flight Checklist

## 3.1 Incremental strict TypeScript and ESLint backend rules

Enable these **after Gate 1**, **one at a time, one commit each** (`chore(strict): enable <setting>`), fixing every error it surfaces in the same commit. A setting that surfaces errors in frozen frontend code is scoped away from that code (per-folder `tsconfig` project or an ESLint `files` override) and the exception is recorded in `docs/BACKEND_AUDIT.md`; the frontend is never edited to satisfy a backend rule.

| # | Setting | Where | Why it matters here |
|---|---|---|---|
| 1 | `noUncheckedIndexedAccess` | `tsconfig.json` | `rows[0]` is `T \| undefined`: forces handling of "no row" (a missing session, an unknown slug) |
| 2 | `exactOptionalPropertyTypes` | `tsconfig.json` | Distinguishes an absent key from `undefined` in DTOs and Zod outputs (`company?: string` vs `company: undefined`) |
| 3 | `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noImplicitReturns` | `tsconfig.json` | Safer `AppError` subclasses and status mappers; no accidental fallthrough in event-type switches |
| 4 | `noPropertyAccessFromIndexSignature`, `useUnknownInCatchVariables`, `verbatimModuleSyntax` | `tsconfig.json` | `process.env.X` style reads banned by type; `catch (e)` is `unknown`; type-only imports stay type-only (keeps `server-only` out of client bundles) |
| 5 | `@typescript-eslint/switch-exhaustiveness-check` | ESLint | Every `ErrorCode`, `InquiryStatus`, `DbRole` and webhook event type is handled |
| 6 | `@typescript-eslint/no-floating-promises`, `no-misused-promises` | ESLint | No forgotten `await` in actions, handlers, `after()` callbacks; scoped off only for runners that await for you |
| 7 | `no-restricted-properties` for `process.env` | ESLint | Single validated configuration source (`src/env.ts`) |
| 8 | `no-restricted-syntax`: `sql.raw(...)`, `import { sql as x }`, `dangerouslySetInnerHTML` | ESLint | Injection sinks closed (JSON-LD is the one reviewed exception, in its own file) |
| 9 | `no-restricted-imports` / import-boundary selector for `@/server/**`, `@/env`, `server-only` from Client Components, `components/**` and `src/shared/**` | ESLint | Secrets and server code never reach the browser; type-only imports and `errors.ts`/`result.ts` stay allowed |
| 10 | `no-console` in `src/server/**` and `app/api/**` | ESLint | Logging only through the redacting logger |
| 11 | `npm run check:server-only` | CI script | Every `src/server/**` file starts with `import 'server-only'` (explicit, reasoned exemptions only) |
| 12 | A guard test that every non-GET Route Handler calls `guardMutation` | Unit test | CSRF protection cannot be forgotten on a new endpoint |

```js
// eslint.config.mjs (flat config) - additions, merged into the existing array, never replacing it
const SERVER_IMPORT = '^(@/server(?!/lib/(errors|result)$)(/|$)|@/env$|server-only$)';
export default [
  // ...existing config...
  {
    files: ['src/server/**/*.{ts,tsx}', 'app/api/**/*.{ts,tsx}'],
    rules: { 'no-console': 'error' },
  },
  {
    files: ['components/**/*.{ts,tsx}', 'src/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error',
        { selector: `ImportDeclaration[importKind!='type'][source.value=/${SERVER_IMPORT}/]`, message: 'Server code must not reach the browser. Use a Server Action or import type.' },
        { selector: `ImportExpression[source.value=/${SERVER_IMPORT}/]`, message: 'Server code must not reach the browser.' },
      ],
    },
  },
  {
    // any file that says 'use client', wherever it lives
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error',
        { selector: `Program:has(> ExpressionStatement[directive='use client']) ImportDeclaration[importKind!='type'][source.value=/${SERVER_IMPORT}/]`, message: 'A Client Component must not import server code.' },
        { selector: "CallExpression[callee.object.name='sql'][callee.property.name='raw']", message: 'sql.raw is banned: bind parameters instead.' },
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'Raw HTML is only allowed in the reviewed JSON-LD component.' },
      ],
    },
  },
];
```
> Note for Claude Code: a later config block that sets `no-restricted-syntax` **replaces** an earlier one for the same files. When several blocks apply to one file, build one array from shared constants, as in the snippet, instead of relying on merging.

## 3.2 Architectural decision matrix ("Open Decisions")

Each row states the **Recommended Default used by this plan**, the main alternative, and **what you must confirm before which phase**. If you pick the alternative, tell Claude Code **before** the listed sub-step so it can adapt that step; nothing after it assumes the default silently.

| Decision | Recommended default (used above) | Alternative | Why the default | Confirm before |
|---|---|---|---|---|
| Postgres provider | **Neon** (pooled + unpooled endpoints, instant branches, point-in-time restore) | Supabase Postgres | Plain Postgres roles and RLS only, so both work; Neon's branching gives the pre-migration restore point and schema-only preview branches. Supabase works too, minus its Auth/PostgREST (not used) | **1.1** (connection strings, role creation path) |
| Object storage | **Cloudflare R2** (S3 API, no egress fees, custom domain) | Supabase Storage / Vercel Blob | Presigned PUT with a signed type and size fits the 2.6 design; no egress cost for a media-heavy portfolio | **2.6** |
| Admin auth | **Custom DB-backed sessions** (Argon2id, hashed tokens, `__Host-` cookie) | Auth.js / Better Auth | One or two admins, no social login, smallest dependency and attack surface, and the session table is covered by RLS tests. Choose a library if you need passkeys, SSO or many users | **2.4** |
| Passkeys at launch | **Off**; TOTP-ready verification only, enrollment UI as a follow-up | Passkeys on day one | Needs an enrollment UI and recovery design; not required to launch safely | **2.4** |
| MFA at launch | **Optional per user, enforced if `mfa_enabled`**; owner should enroll right after launch | Mandatory for every admin from the first login | Mandatory MFA needs the enrollment flow first; do not lock yourself out | **2.4** and launch |
| Email provider and domain | **Resend**, sending from a **subdomain** (`mail.<domain>`) | Root domain | A subdomain protects the root domain's reputation and keeps DMARC reports separate | **2.3** |
| Email under test | **Dry-run file** in CI, a test inbox for manual runs | A provider test address in CI | No provider call in CI, and the switch is rejected by `getEnv()` in production | **4.3** |
| Turnstile mode | **Managed / non-interactive** (no layout shift) | Invisible, or interactive | Lowest friction; the server verifies hostname and action either way | **2.2** |
| Database driver | **`pg` over TCP** with one pool per role | Neon serverless (WebSocket) driver | Identical code path against a CI container and a laptop; the pooler is plain PgBouncer. Edge runtime is not used for database code | **1.1** |
| Role model | **Four separate LOGIN roles**, no membership, no `SET ROLE` | One login role + `SET ROLE` | Prevents SQL injection from escalating to admin by switching role | **1.3** |
| Rate-limit failure policy | **Closed** for login/admin/presign, **open (bounded in-memory)** for the public inquiry | Closed everywhere / open everywhere | A lead form should survive a Redis outage; a login must not | **3.1** |
| Hosting plan / cron | **Daily cron** as a safety net, with `after()` as the primary email path | Pro plan with minute-level cron, or a queue sweeper | Hobby allows daily cron; mail is sent at request time anyway | **2.3** |
| Error tracking | **Pino JSON logs first; Sentry (server-side, scrubbed, optional) hook** | None / another vendor | The hook is provider-neutral and a missing DSN changes nothing; add the client SDK only after a CSP review | **3.5** |
| Preview environments | **Schema-only Neon branch** per preview, Turnstile and email on test settings, `APP_ENV=preview` | Copy of production data | Previews must never hold visitors' personal data | **Launch** |
| Lead data retention | **Decide N months (suggest 24)** and add a purge job later | Keep forever | Personal data should not outlive its purpose; the purge job is a follow-up, but N must be decided and stated in the privacy notice | **Launch (blocking)** |
| Cache Components | **On** (`cacheComponents: true`) if the audit shows the project already uses it; otherwise tag-based `unstable_cache` equivalents | Always on | Don't flip a global caching mode as a side effect of a backend plan | **2.5** |

## 3.3 Pre-flight secrets and external accounts checklist

Everything below must exist **before** the phase named. Put every secret straight into the hosting provider's environment settings or your password manager; **never paste a secret into a chat, a commit, an issue or a log.** Tell Claude Code only the **names** and which are set.

**Before Phase 1 (database)**
- [ ] A Postgres project (Neon, or your chosen provider) with a **development** branch and a **production** branch; production branch protected where the plan allows.
- [ ] Four login roles created (`app_anonymous`, `app_authenticated`, `app_admin`, `app_worker`) with strong generated passwords, **before** the first migration; plus the owner role.
- [ ] Pooled connection strings for the four runtime roles; the **unpooled owner** string stored only on your machine / a protected CI environment.
- [ ] Docker installed locally (container tests and the e2e stack).

**Before Phase 2 (intake, email, media)**
- [ ] **Cloudflare Turnstile** widget (site key public, secret server-side) with the production hostname; Cloudflare's published test keys for local/CI.
- [ ] **Resend** account; sending domain or subdomain added; DNS records published: **SPF**, **DKIM**, and **DMARC** (at least `v=DMARC1; p=quarantine; rua=mailto:<a mailbox you read>`, published only after SPF and DKIM pass a real test message); an API key limited to sending for that domain; a webhook endpoint created **after** the webhook route is deployed (events `email.delivered`, `email.bounced`, `email.complained`) and its signing secret.
- [ ] A founder notification address and a studio reply-to address.
- [ ] **Cloudflare R2** bucket (public media only), custom domain attached, `r2.dev` disabled, a bucket-scoped API token, CORS for `PUT` from the site origin.
- [ ] Random secrets generated (`openssl rand -hex 32`): `ADMIN_SESSION_SECRET`, `IP_HASH_PEPPER`, `CRON_SECRET`, `HEALTHCHECK_SECRET`; and a 32-byte base64 `ADMIN_MFA_ENCRYPTION_KEY` (`openssl rand -base64 32`).
- [ ] The initial admin's email, name and a password of at least 14 characters (used once by the seed, then deleted).

**Before Phase 3 (limits, logging, webhooks, telemetry)**
- [ ] **Upstash Redis** database in the region nearest your function region, eviction **off**, TLS on; REST URL and token. A separate database for previews.
- [ ] The hosting project's function region chosen and aligned with the database and Redis regions.
- [ ] (Optional) A Sentry project and DSN. No browser SDK.

**Before Phase 4 (tests, CI, launch)**
- [ ] A GitHub repository with Actions enabled and at least one open pull request (workflows triggered by `pull_request` only run once a PR exists).
- [ ] Container image digests recorded for `postgres:17-alpine`, `redis:7`, `hiett/serverless-redis-http`, MinIO and PgBouncer (`docker pull` then `docker inspect`).
- [ ] The latest full commit SHA of every GitHub Action used, looked up when writing the workflow.
- [ ] The production domain and DNS access; a monitor (uptime service) for `/api/health`.
- [ ] A decided **lead retention period**, and the privacy notice updated to state it.

---

*End of BACKEND_PLAN.md. Execute one sub-step at a time. Do not batch. Do not skip a Gate.*
