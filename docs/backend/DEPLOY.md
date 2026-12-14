# Deploying the backend

The one place that records everything configured **outside the code**: hosting, database, email, bot check, media, Redis, cron and the first admin. Names only, never a secret: values live in Vercel and in each provider's dashboard. `npm run build` stops on a missing or malformed variable (`env.ts`), and `tests/unit/deploy-doc.test.ts` fails if a variable in `.env.example`, `env.ts` or `env.client.ts` is missing from section 1, or if a secret-looking value is pasted here.

## How to read the boxes

- `- [x]` **Verified in this repository**, with the evidence named (a file, a command, a test). It will stay true until the code changes.
- `- [ ]` A step in an external dashboard or on a machine only you control. **Nothing here can verify it**, so it stays open until you do it. When you do, tick it and add the date and your initials after the text.
- `- N/A — reason` Does not apply, with the reason.
- **BLOCKED** marks an open box that cannot be done yet because something in the code is missing. Each says what.

Status when this was written (2026-12-13): the code-side boxes are checked; every dashboard box is open, because this checklist was written without access to Vercel, Neon, Resend, Cloudflare or Upstash. **That is deliberate: a ticked box here must mean someone saw it.** Two items are **BLOCKED** by missing code (the Resend webhook route in section 3, the Turnstile widget in section 4), and three decisions (D1 to D3 under section 1) need you before the preview environment is meaningful.

## Project facts

| | Value |
|---|---|
| Production URL | `https://savriol.com` (`data/portfolio.ts` marks it `[SLOT] final production domain`: confirm it, because `APP_URL`, `NEXT_PUBLIC_APP_URL`, `BETTER_AUTH_URL`, the R2 CORS origin, the Turnstile hostnames and the Resend domain all follow it) |
| Repository | `PriyanshuTiwari-ing/your-wrk` |
| Database name | `savriol` (Neon, Postgres 17 is what the tests run on) |
| Neon login roles | `savriol_owner` (migrations only), `savriol_app` (runtime), `savriol_auth` (Better Auth only) |
| Group roles (created by migration `0003`, no login) | `app_anon`, `app_admin`, `app_worker` |
| Cron | `GET /api/cron/outbox`, `0 6 * * *` (daily, 06:00 UTC), in `vercel.json` |
| Probes | `GET /api/health` (liveness), `GET /api/health/ready` (readiness, detail with `Bearer CRON_SECRET`); see `HEALTH.md` |
| Webhook (not built on this branch yet) | `POST https://savriol.com/api/webhooks/resend` |
| Auth cookie prefix | `savriol` (`savriol.session_token`) |
| Sender and inbox | `Savriol <hello@savriol.com>`, `hello@savriol.com` (both `[SLOT]` in `data/portfolio.ts`) |
| Production branch of the repo | not decided: there is no `main` yet; Vercel's "Production Branch" must be set to the branch you release from |

## 1. Vercel

Variables per environment. **Kind:** *secret* = mark "Sensitive" in Vercel; *public* = `NEXT_PUBLIC_*`, inlined into the browser bundle at **build** time (changing one needs a redeploy); *config* = not secret. Generate every random secret with `openssl rand -hex 32` and use a **different** value in each environment.

| Variable | Kind | Production | Preview | Development |
|---|---|---|---|---|
| `NODE_ENV` | system | set by Vercel (`production`) | set by Vercel (**also `production`**, see decision D1) | set by Next (`development`) |
| `APP_URL` | config | `https://savriol.com` | a stable preview URL (decision D2) | `http://localhost:3000` |
| `NEXT_PUBLIC_APP_URL` | public | same as `APP_URL` | same as `APP_URL` | `http://localhost:3000` |
| `BETTER_AUTH_URL` | config | same as `APP_URL` | same as `APP_URL` | `http://localhost:3000` |
| `SITE_HOST` | config | unset (set to `savriol.com` only with `ANALYTICS_ENABLED=1`) | unset | unset |
| `DATABASE_URL` | secret | Neon production branch, role `savriol_app`, **pooled** | Neon preview branch, role `savriol_app`, pooled | Neon development branch, `savriol_app`, pooled |
| `DATABASE_URL_AUTH` | secret | production branch, role `savriol_auth`, **pooled** | preview branch, `savriol_auth`, pooled | development branch, `savriol_auth`, pooled |
| `DATABASE_URL_MIGRATE` | secret | **not set in Vercel** | **not set in Vercel** | your own `.env.local` only, pointed at the development branch |
| `UPSTASH_REDIS_REST_URL` | secret | production database | **separate** preview database | development database (or a local SRH) |
| `UPSTASH_REDIS_REST_TOKEN` | secret | production database token | preview database token | development token |
| `RESEND_API_KEY` | secret | key with "Sending access" to the production domain | separate key (decision D3) | separate key |
| `RESEND_WEBHOOK_SECRET` | secret | from the production webhook (section 3), `whsec_…` | a valid-format unused value, `whsec_…` (no webhook is configured for previews) | same |
| `EMAIL_FROM` | config | `Savriol <hello@savriol.com>` | Resend's shared test sender (decision D3) | same |
| `FOUNDER_EMAIL` | config | the founder's inbox | the Resend account owner's own address | your own address |
| `CONTACT_FROM_EMAIL` | config | `Savriol <hello@savriol.com>` (**the live form needs this**, see below) | as `EMAIL_FROM` | as `EMAIL_FROM` |
| `CONTACT_TO_EMAIL` | config | the founder's inbox (**the live form needs this**) | the Resend account owner's own address | your own address |
| `TURNSTILE_SECRET_KEY` | secret | production widget secret | decision D1 | Cloudflare's always-pass test secret (public, in `.env.example`) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | public | production widget site key | decision D1 | Cloudflare's always-pass test site key (public, in `.env.example`) |
| `BETTER_AUTH_SECRET` | secret | unique, 32+ characters; changing it signs everyone out | different | different |
| `R2_ACCOUNT_ID` | config | the Cloudflare account id | same account | same account |
| `R2_ACCESS_KEY_ID` | secret | token scoped to the production bucket only | token for the preview bucket | token for a development bucket |
| `R2_SECRET_ACCESS_KEY` | secret | that token's secret | preview token's secret | development token's secret |
| `R2_BUCKET` | config | production bucket (name to decide; `.env.example` suggests `savriol-media`) | a **separate** preview bucket | a separate development bucket |
| `R2_PUBLIC_BASE_URL` | config | the bucket's custom domain, e.g. `https://media.savriol.com` (to decide) | the preview bucket's domain | the development bucket's domain |
| `CRON_SECRET` | secret | unique; Vercel Cron sends it as `Authorization: Bearer …` | different (previews run no cron, but `/api/health/ready` uses it) | any |
| `IP_HASH_SECRET` | secret | unique; **do not rotate casually** (it breaks continuity of stored IP hashes) | different | different |
| `RATE_LIMIT_SECRET` | secret | unique (legacy name, still required until the proxy moves to `IP_HASH_SECRET`) | different | different |
| `LOG_LEVEL` | config | `info` | `info` | `debug` |
| `CSP_ENFORCE` | config | `0` until `docs/upgrade/ADR-csp.md` is resolved, then `1` | `0` | `0` |
| `ANALYTICS_ENABLED` | config | `0` until the EU legal review is done | `0` | `0` |

**The live contact form needs the legacy pair.** The form on the site posts to `/api/contact`, which sends through `RESEND_API_KEY`, `CONTACT_FROM_EMAIL` and `CONTACT_TO_EMAIL`. With either address missing it answers 503 (`server/email/send-contact.ts`). The newer intake `/api/inquiries` (database, outbox, Turnstile) is built and tested but **no page calls it yet**, so `FOUNDER_EMAIL`, `EMAIL_FROM`, `TURNSTILE_SECRET_KEY` and the webhook are required to boot but do nothing for visitors until the form is wired to it.

Checklist:

- [ ] Every variable above is set in **Production** with a real value (nothing left empty or at an example value).
- [ ] Every variable is set in **Preview** and **Development** (Vercel project settings, Environment Variables), each scoped to its own environment, so a preview can never read a production value.
- [ ] Every *secret* row is marked **Sensitive**; no `NEXT_PUBLIC_*` value is a secret.
- [ ] `DATABASE_URL_MIGRATE` appears in **no** Vercel environment (the app never reads it; it is the owner role).
- [ ] The Production branch in Vercel is set to the branch you release from (there is no `main` yet).
- [ ] Domain `savriol.com` (and `www`, if used, redirecting to it) is attached and shows a valid certificate. The security headers (HSTS, CSP, COOP, CORP) come from `next.config.ts`.
- [ ] Deployment Protection (Vercel Authentication) is on for **Preview** deployments, so preview URLs are not public.
- [ ] Function region chosen **and the same region as Neon and Upstash** (section 6). Nothing in the repo sets a region, so Vercel's default applies (`iad1`, Washington, D.C., at the time of writing: confirm in Settings, Functions).
- [x] No environment variable is read outside `env.ts`, `env.client.ts`, `next.config.ts`, `scripts/**` and tests: ESLint `no-restricted-properties` rejects it (checked on every lint run).
- [x] The build fails on a missing or malformed variable and names only the key (`npm run check:env` runs inside `npm run build`).
- [x] Every variable of `.env.example`, `env.ts` and `env.client.ts` is in the table above (`tests/unit/deploy-doc.test.ts`).

### Decisions this checklist cannot make for you

- **D1. Preview and Turnstile.** The plan was "Preview uses Turnstile test keys", but `server/security/turnstile.ts` accepts a test secret only when `NODE_ENV !== "production"`, and **Vercel Preview builds run with `NODE_ENV=production`**. The hostname Cloudflare's test secrets report is not documented to be yours (check before relying on it), so on a preview the hostname check is likely to reject every submission as spam. Either give Preview real widget keys (with the preview URL added to the widget's hostnames; hostnames cannot be wildcards, so this needs D2), or change the code to accept the test secret on preview deployments (a security-relevant change that needs its own step and tests). Until decided, previews cannot submit through `/api/inquiries`. Today this has no effect on visitors, because the live form does not use it.
- **D2. A stable URL for previews.** `APP_URL` must be a full URL, and Vercel gives every preview deployment a different one. Pick one: assign a fixed domain to a preview branch (for example `preview.savriol.com`) and use it in Preview, or accept that auth callbacks and the origin checks only work on that one URL.
- **D3. Preview email.** There is no dry-run switch (`RESEND_DRY_RUN` was not built: step 4.7 is blocked). A preview that holds a real `RESEND_API_KEY` and a verified domain would email real people who fill in a form there. Safest: in Preview and Development use Resend's shared test sender (`onboarding@resend.dev`), which can only deliver to the Resend account owner's own address. Confirmation emails to visitors then fail with a non-retryable error in previews, which is fine.

## 2. Neon

- [ ] The **production branch is protected**. Protected branches are a paid-plan feature (Neon documents Launch and Scale), so on the Free plan this is N/A until you upgrade; record the plan here: ________. A protected branch cannot be deleted or reset, and its child branches get new role passwords automatically. Source: [Protected branches](https://neon.com/docs/guides/protected-branches).
- [ ] **Create the login roles `savriol_app` and `savriol_auth` BEFORE the first migration**, in the Neon console, with the generated strong passwords (never a chosen one). Migration `0004` creates the `savriol_auth` policies only if that role already exists; otherwise it skips them with a `NOTICE`, and the admin sign-in then fails with no error at migration time. (`0003` does the same for the `savriol_app` grants.)
- [ ] `savriol_owner` exists and is the **owner** of the database `savriol`.
- [ ] Runtime URLs in Vercel use the **pooled** host (`-pooler` in the host name) for `savriol_app` and `savriol_auth`. The owner URL is **unpooled** and exists only on the machine or CI secret store that runs migrations.
- [ ] Migrate production from a trusted machine: `DATABASE_URL_MIGRATE='<production owner url, unpooled>' npm run db:migrate`, then `npm run db:verify` (`ok, 7 migrations applied and unchanged`). `drizzle.config.ts` and the scripts refuse a pooled host and the app roles. Apply to a throwaway branch first (`MIGRATIONS.md`, rule 4).
- [ ] Spot-check the policies exist: `select count(*) from pg_policies;` returns **35** at migration `0006` (a lower number means a role was missing when the migration ran).
- [ ] Seed the case studies once: `DATABASE_URL_MIGRATE='<owner url>' npm run db:seed` (idempotent: it never overwrites an edit made in the admin).
- [ ] Create the **preview** branch as a **schema-only** branch of production, so previews never hold visitors' data. Point Preview's `DATABASE_URL` and `DATABASE_URL_AUTH` at it.
- [ ] Set the history window (Settings) and note the plan's limit in `BACKUP.md`; run the restore drill there once before launch.
- N/A — no CI migration job: `backend.yml` deliberately holds no secrets, so migrations are run by hand from a trusted machine, and the owner URL is never stored in Vercel or in GitHub. If you later add a deploy job, keep the owner URL in a protected GitHub Environment, not in repository secrets.

## 3. Resend

- [ ] Domain `savriol.com` added in Resend (Domains), the DNS records Resend shows entered at your DNS provider, and the domain shows **Verified**. The records cover **SPF** and **DKIM**; copy them exactly as Resend shows them.
- [ ] **DMARC** published: a TXT record at `_dmarc.savriol.com`, at least `v=DMARC1; p=quarantine; rua=mailto:<a mailbox you read>`. Publish it only after SPF and DKIM show as passing for a real test message, or legitimate mail will be quarantined.
- [ ] A **sending-access** API key limited to this domain, stored as `RESEND_API_KEY`.
- [ ] Send one real message from production to a Gmail address and open "Show original": **SPF, DKIM and DMARC all say PASS**.
- [ ] **BLOCKED: the webhook.** The route `POST /api/webhooks/resend` does **not exist on this branch.** It is on `claude/happy-volta-07g7qm` (commit "feat(webhooks): verify resend webhooks with svix and dedupe receipts") and has not been merged. Order: merge it, deploy, then in Resend (Webhooks) add the endpoint `https://savriol.com/api/webhooks/resend` with the events `email.delivered`, `email.bounced` and `email.complained`, copy the signing secret into `RESEND_WEBHOOK_SECRET` in Production, redeploy. Until then the variable only has to be a valid `whsec_…` string for the app to boot. Do not create the webhook in Resend before the route is live: deliveries would fail and be retried.
- [ ] Previews: nothing to configure (decision D3).

## 4. Cloudflare Turnstile

- [ ] A widget exists with mode **Managed**, hostnames: `savriol.com` (and `www.savriol.com` if used). Hostnames must be exact; the preview URL only if D1 chooses real keys on Preview.
- [ ] The widget's **site key** is `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and its **secret** is `TURNSTILE_SECRET_KEY` in Production. The site key is inlined at build time: redeploy after changing it.
- [ ] Keys differ per environment; the always-pass test keys in `.env.example` are used only in Development.
- [x] The server verifies every token, checks hostname and action, and fails closed: a token that does not verify is rejected as spam and an unreachable Cloudflare is `UPSTREAM`, never a pass (`server/security/turnstile.ts`; `tests/unit/turnstile.test.ts`).
- [ ] **BLOCKED: no page shows the widget yet.** `ContactForm` posts to `/api/contact` and has no Turnstile widget or `Idempotency-Key`, so the bot check protects nothing until the form is wired to `/api/inquiries`. That needs a frozen-UI change and a CSP source for `challenges.cloudflare.com`, which no step has authorised yet.

## 5. Cloudflare R2

Details, the CORS JSON and what the server checks are in Appendix A.

- [ ] Bucket created, private by default, named as `R2_BUCKET`. **Only public media belongs in it:** a custom domain makes every object in the bucket readable, not only `media/`.
- [ ] Public read **only** through the custom domain used for `R2_PUBLIC_BASE_URL` (no trailing slash). The bucket's `r2.dev` URL is **disabled**.
- [ ] CORS rule: `PUT` only, `Content-Type` only, origin exactly `APP_URL`; no `*` (Appendix A).
- [ ] API token: Object Read & Write on **this bucket only**, not account-wide.
- [ ] Separate preview and development buckets, each with its own token.
- [ ] Know the gap: an upload is readable at its public URL from the moment it is written, **before** `finalize` accepts or deletes it. The key contains a random UUID and is never listed, but it is not private. Appendix A suggests a lifecycle rule for orphans.
- [x] `next.config.ts` adds the bucket's domain to `img-src` and `images.remotePatterns` and the S3 endpoint to `connect-src` from `R2_ACCOUNT_ID` and `R2_PUBLIC_BASE_URL` at build time. **Changing either variable needs a rebuild.**

## 6. Upstash Redis

- [ ] **Region** is the same as the Vercel function region and the Neon region (the rate limiter waits at most 400 ms for Redis and fails open on a timeout, so a far-away database quietly turns limiting off).
- [ ] **Eviction is disabled** on the rate-limit database, so counters are not dropped under memory pressure. The database holds only small counters and session-cache entries; set a low memory alert.
- [ ] A separate database for Preview and for Development, so a preview can never reset a production limit.
- [ ] TLS on (the default); the REST token is stored as a Sensitive variable.
- [x] A failing or slow Redis never blocks a request: the limiters fail open and the health probe reports `redis: fail` (`tests/integration/rate-limit.test.ts`, `tests/integration/health-down.test.ts`). This is deliberate, and means an outage leaves the contact route unthrottled; decide whether that is acceptable (open question from step 4.6).

## 7. Cron and monitoring

- [x] `vercel.json` has the cron: `/api/cron/outbox`, `0 6 * * *` (daily 06:00 UTC). It is only a safety net: emails go out at request time.
- [ ] `CRON_SECRET` is set in **Production** (Vercel then sends `Authorization: Bearer <CRON_SECRET>` itself). Cron runs only on the production deployment, never on previews.
- [ ] After the first production deploy, Vercel (Settings, Cron Jobs) lists the job; trigger it once and check the answer is JSON counts (`{"claimed":0,"done":0,"retried":0,"dead":0}`), not 401.
- [x] The endpoint answers 401 without the secret and compares it in constant time (`server/security/cron-auth.ts`; `tests/unit/outbox.unit.ts`, `tests/unit/cron-auth.test.ts`).
- [ ] An uptime monitor calls `GET https://savriol.com/api/health` (liveness) and `GET https://savriol.com/api/health/ready` with `Authorization: Bearer <CRON_SECRET>` (readiness, with detail), and alerts on a non-200. See `HEALTH.md`.

## 8. First admin

There is no sign-up. The first admin is created from code, from a **trusted machine** (your own, disk-encrypted, not shared, not a CI runner).

- [ ] Put the production values in the environment of one shell, **not** in a file you keep: the script loads `.env.local` and the app's configuration needs every variable. The simplest safe way: `vercel env pull .env.local --environment=production`, run the command below, then **delete `.env.local` immediately** (`git check-ignore .env.local` must print the path: it is ignored).
- [ ] Run `npm run admin:create`. It asks for the email, then the password twice without echo (12 to 128 characters; a password-manager value). It refuses to run if an admin exists unless you pass `--force-additional`. It prints only `admin created`.
- [ ] Sign in at `https://savriol.com/admin/login` and you are sent to `/admin/security/setup`: **enable two-factor immediately**, scan the QR with an authenticator app, confirm a code, and store the **backup codes** in a password manager. Until two-factor is on, the admin cannot reach any other admin page.
- [ ] Confirm what a stranger sees: `curl -s -o /dev/null -w '%{http_code}' https://savriol.com/api/admin/leads` prints `401`, and `https://savriol.com/admin` redirects to `/admin/login`.
- [ ] Optionally add a passkey on `/admin/security`, and note where the backup codes are.
- [x] Sign-up is disabled, two-factor is mandatory for every admin page, sessions are checked on every request, and a plain user or an admin without two-factor is refused (`tests/integration/auth-guard.test.ts`; policy in `AUTH.md`).

## 9. Go-live order

1. Neon: roles, then migrate, verify, seed (section 2).
2. Cloudflare and Upstash: bucket, widget, Redis database (sections 4 to 6).
3. Resend: domain verified, DMARC (section 3).
4. Vercel: every variable (section 1), then deploy.
5. Cron secret and monitor (section 7).
6. First admin and two-factor (section 8).
7. Smoke test below.
8. Run the restore drill once (`BACKUP.md`).

### Smoke test after the first deploy

```bash
curl -s https://savriol.com/api/health                      # {"status":"ok"}
curl -s https://savriol.com/api/health/ready                # {"status":"ok"}   (503 + "degraded" otherwise)
curl -s -H "Authorization: Bearer $CRON_SECRET" https://savriol.com/api/health/ready
                                                            # {"status":"ok","db":"ok","redis":"ok","outboxLagSeconds":0}
curl -s -o /dev/null -w '%{http_code}\n' https://savriol.com/api/admin/leads   # 401
```

Then submit the contact form once from a real browser and confirm the email arrives and passes SPF, DKIM and DMARC.

## Appendix A. Cloudflare R2 details (from step 2.16)

The admin uploads images from the browser straight to R2 with a short-lived signed URL (`POST /api/admin/media/presign`), then asks the server to verify the object (`POST /api/admin/media/finalize`). Verified images are shown from the bucket's public domain (`R2_PUBLIC_BASE_URL`).

### Variables

| Variable | What it is |
|---|---|
| `R2_ACCOUNT_ID` | The Cloudflare account id; the S3 endpoint is `https://<account>.r2.cloudflarestorage.com`. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | An R2 API token limited to **Object Read & Write on this one bucket**. Not an account-wide key. |
| `R2_BUCKET` | The bucket name. |
| `R2_PUBLIC_BASE_URL` | The bucket's public domain (a custom domain on the bucket, or its `r2.dev` URL). Objects are `media/<year>/<uuid>.<ext>`. |

### CORS on the bucket

The browser's `PUT` goes to the R2 endpoint, a different origin from the site, so the bucket needs a CORS rule that allows exactly that and nothing more. In the Cloudflare dashboard, R2, the bucket, Settings, CORS policy:

```json
[
  {
    "AllowedOrigins": ["https://savriol.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

Use the value of `APP_URL` for the origin (and add `http://localhost:3000` only on a development bucket). No `GET` is needed: the public domain serves the images, and the server reads objects back over the S3 API, not through the browser. Do not use `"*"` for origins or headers.

### Public access

Only the `media/` prefix is meant to be public. Anything the server rejects is deleted from the bucket, and a pending upload that is never finalized is an orphan with no link to it; a lifecycle rule that deletes objects older than a day under `media/` that are not referenced is a sensible clean-up for a later step.

### Content Security Policy

`next.config.ts` adds the S3 endpoint to `connect-src` and the public domain to `img-src` and to `images.remotePatterns` (`/media/**`), reading `R2_ACCOUNT_ID` and `R2_PUBLIC_BASE_URL` from the environment at build time. Change either variable and the site has to be rebuilt.

### What the server checks

Nothing the browser declares is believed. `finalize` reads the object back and checks: the size R2 reports equals the declared size and is at most 8 MiB; the file's magic bytes say AVIF, WebP, PNG or JPEG and match the declared type; the SHA-256 of the bytes matches the one the browser sent (when it sent one); the image header has a width and a height. Any failure deletes the object, marks the asset `rejected` and answers 400.
