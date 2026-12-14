# Zero-downtime launch runbook

**Status: NOT EXECUTED.** Written 2026-12-13 at commit `16a0e21`. Nothing in this file has been run against production, no result below has been filled in, and **launch is a no-go until the blockers in section 0 are cleared or knowingly accepted.**

The goal is to ship with no downtime and a tested way back. It is safe to launch this way because of three facts, each checked rather than assumed:

- **Every migration is expand-only** (adds, never drops, renames or tightens), so the previous app version keeps working on the new schema and rolling the app back never needs rolling the data back. `tests/unit/migrations-expand-only.test.ts` fails on any migration that is not.
- **The public site does not need the database.** It serves bundled content when the database is unreachable or empty (`server/services/public-content.ts`, step 2.15), so deploying before seeding, or losing the database, does not take the site down.
- **Vercel keeps every previous deployment**, and promoting one is instant.

## How to run it: the go protocol

Production is touched only on your explicit word in chat. For each step:

1. Claude states the exact command, where it runs, what it will change, and how to undo it.
2. You reply **`go <step>`** (for example `go 3`). Nothing runs on `ok`, silence, or a general "continue".
3. Claude runs that step only, shows the output with every secret and personal value removed, and fills in the Record row below.
4. If the result is not the expected one, the step stops and the **Abort** line applies. Claude does not retry a production command on its own.

Read-only commands against production (a `curl` of `/api/health`, a `select` in Neon) need a `go` too. Times are UTC, written as `2026-12-14T09:30Z`. "By" is whoever ran it.

This session has no production access (no Vercel, Neon, Resend, Cloudflare or DNS credentials). The commands are run from **your** trusted machine, and Claude can run them there only if you attach it.

---

## 0. Readiness gate (before step 1)

### Gates that run locally (verified 2026-12-13 at `16a0e21`)

| Gate | Result |
|---|---|
| `npx tsc --noEmit` | pass |
| `npm run lint` | pass |
| `npm run build` | pass (`/api/health`, `/api/health/ready`, `/api/inquiries`, `/api/contact` are dynamic) |
| `npm run test:unit` | pass, 226 tests (includes the migration and workflow guards) |
| `npm run test:int` (RLS anon, roles, services, auth guard, rate limit, health, checksum) | pass, 124 tests on real Postgres 17 and Redis 7 |
| `npm run test:node` (older suite) | pass, 566 tests |
| `npm audit --audit-level=high` | pass (exit 0). 11 **moderate** advisories remain, all in dev tooling (`drizzle-kit`/`esbuild`, `testcontainers`/`glob`), none in what ships; npm's suggested fixes are major downgrades and were not applied |

### Gates that cannot run yet

| Gate | Why |
|---|---|
| `npm run test:e2e` | There is no `test:e2e` script, no `tests/e2e`, no `docker-compose.test.yml`. Step 4.7 is blocked: the contact form is not wired to `/api/inquiries`. |
| `npx tsx scripts/api-smoke.ts` | The script does not exist. |
| CI on GitHub | `quality`, `static-analysis` and `backend` trigger on `pull_request`, and no pull request exists, so none has ever run. "CI green on the merge commit" cannot be true yet. |
| `curl -s https://<host>/api/health` | The Gate 4 command has an empty host. Production's host is `savriol.com`, which `data/portfolio.ts` still marks `[SLOT] final production domain`. |

### Blockers

Each is something this runbook cannot work around. Clear it, or write "accepted" with a reason and your initials.

| # | Blocker | Effect on this runbook | Resolved |
|---|---|---|---|
| B1 | **No merge target.** There is no `main`; this branch was built on top of `claude/zen-sagan-hap7as` plus two files from `claude/happy-volta-07g7qm`. "Merge only this branch" needs a named destination and a decision about the other branches. | Step 1 | |
| B2 | **No pull request, so no CI run.** Open one and get `quality`, `static-analysis` and `backend` green. | Step 1 | |
| B3 | **Production configuration is not done.** Every dashboard box in `DEPLOY.md` (Vercel variables, Neon roles and protection, Resend domain and DMARC, Turnstile, R2, Upstash, cron secret) is open. | Steps 2 to 6 | |
| B4 | **The contact form is not wired to the new intake.** It posts to the legacy `/api/contact` (an email, no database, no outbox, no Turnstile). So "submit one real inquiry … see it in `/admin/leads`" cannot happen through the site, and `/api/inquiries` cannot be exercised by hand (it needs a real Turnstile token from a widget that no page renders). | Smoke tests S6, S8 |
| B5 | **The Resend webhook route does not exist on this branch** (`/api/webhooks/resend`; it is on `claude/happy-volta-07g7qm`, unmerged). | Smoke test S9 |
| B6 | **The Neon restore drill has never been run.** Only a local logical restore was rehearsed (`BACKUP.md`). The rollback in step 8 rests on a Neon restore nobody has tried. | Step 8 |
| B7 | **Open decisions** recorded elsewhere: D1 to D3 in `DEPLOY.md` (Preview and Turnstile, a stable preview URL, preview email); rate limiters fail open when Redis is down, so the contact route is unthrottled in an outage (4.6); any group role can be reached with `SET ROLE` from the app's connection, so SQL injection would escalate to admin (4.3). | Risk acceptance | |

Recommended: **do not launch the database-backed intake, the admin or the webhook until B4 and B5 are done**, because those are exactly what smoke tests S6 to S9 would prove. What *can* launch now is the site plus the admin and health endpoints, with the contact form still on its legacy email path. If you choose that, write "scope: site, admin, health; form stays on /api/contact" here and mark S6 (database half) and S9 as N/A with that reason.

**Scope decided:** ____________________  **By / date:** ____________

---

## 1. Freeze

**Production action:** none (repository only). **Go required:** `go 1`.

Purpose: nothing changes under the launch.

1. Name the branch being released and its target (B1). Record the merge commit SHA.
2. Merge **only** this branch. Pause every other merge, and any automated dependency-update pull requests, until step 9.
3. On the merge commit, `quality`, `static-analysis` and `backend` are all green (B2).
4. Tag it: `git tag -a launch-2026-12-14 -m "launch" <sha>` and push the tag.

**Abort if** any check is red. Fix forward on the branch, do not merge over it.

| Time (UTC) | Commit SHA | CI result | By |
|---|---|---|---|
| — | — | — | — |

## 2. Snapshot

**Production action:** creates a Neon branch (copy-on-write, instant, no effect on production). **Go required:** `go 2`.

```bash
neonctl branches create --project-id <project-id> --name pre-launch-2026-12-14 --parent production
```

Write down the branch id and the current time: they are the restore point. The branch holds a copy of production, personal data included: keep access narrow. If production is empty because this is the first launch, take the branch anyway: the point is to prove the procedure.

**Undo:** `neonctl branches delete pre-launch-2026-12-14 --project-id <project-id>`.

| Time (UTC) | Branch id | Parent | By |
|---|---|---|---|
| — | — | — | — |

## 3. Migrate

**Production action:** changes the production schema. **Go required:** `go 3`. Run from a trusted machine, with the **unpooled owner** URL in the shell, never in a file you keep and never in Vercel.

Before: the login roles must already exist, or migrations `0003` and `0004` skip their grants and policies **silently** (DEPLOY.md, section 2).

```bash
# 3a. roles exist (expect 2 rows)
psql "$OWNER_URL" -Atc "select rolname from pg_roles where rolname in ('savriol_app','savriol_auth') order by 1"
# 3b. migrate, then verify
DATABASE_URL_MIGRATE="$OWNER_URL" npm run db:migrate
DATABASE_URL_MIGRATE="$OWNER_URL" npm run db:verify          # ok, 7 migrations applied and unchanged
# 3c. the policies landed (expect 35)
psql "$OWNER_URL" -Atc "select count(*) from pg_policies"
```

Why this is safe live: every migration only adds (`tests/unit/migrations-expand-only.test.ts`), so the currently deployed version, and any previous one, runs unchanged on the new schema. **If production already has an older schema,** apply to a branch of it first (`MIGRATIONS.md`, rule 4) and read the SQL of anything newer than what is applied.

**Abort if** `db:migrate` errors, `db:verify` reports a mismatch, or the policy count is not 35. Do not retry blindly. Drizzle applies the pending migrations in one transaction, so a failure normally leaves the schema as it was; read the error. If you find a half-state anyway, restore from the step 2 branch (step 8).

| Time (UTC) | Roles found | `db:verify` | Policies | By |
|---|---|---|---|---|
| — | — | — | — | — |

## 4. Seed content

**Production action:** inserts the three case studies. **Go required:** `go 4`.

```bash
DATABASE_URL_MIGRATE="$OWNER_URL" npm run db:seed     # first run: inserted 3, skipped 0
DATABASE_URL_MIGRATE="$OWNER_URL" npm run db:seed     # second run: inserted 0, skipped 3  (idempotent)
```

It never overwrites an edit made in the admin. **Undo:** none needed; to remove the rows, restore (step 8) or soft-delete them in the admin.

| Time (UTC) | First run | Second run | By |
|---|---|---|---|
| — | — | — | — |

## 5. Deploy

**Production action:** publishes the app. **Go required:** `go 5`.

1. Confirm every Production variable in Vercel (`DEPLOY.md`, section 1), especially the `NEXT_PUBLIC_*` ones, which are inlined at **build** time.
2. Deploy the tagged commit to Production (Vercel builds it; `npm run build` fails on a bad variable and names only the key).
3. Before moving the domain, open the deployment's own URL and check the home page, `/work/editorial-storefront` and `/api/health`.
4. Promote / let the domain point at it. Note the **previous** production deployment's URL: it is the rollback target.

The public site works even before step 4 has run, because of the bundled-content fallback.

**Abort if** the build fails (nothing changed in production: the old deployment still serves) or the deployment URL shows errors (do not promote it).

| Time (UTC) | Deployment URL | Previous deployment URL (rollback target) | By |
|---|---|---|---|
| — | — | — | — |

## 6. Smoke tests against production

**Production action:** read requests, plus writes in S5, S7 and S8. **Go required:** `go 6` for the read-only ones, and again `go S5`, `go S7`, `go S8` for the writing ones.

Pass means exactly what the second column says. Any fail stops the launch (step 8 if it is already live).

| # | Test | Pass means | Result | Time (UTC) |
|---|---|---|---|---|
| S1 | `curl -s https://savriol.com/api/health` | `{"status":"ok"}`, HTTP 200 | — | — |
| S2 | `curl -s -w ' [%{http_code}]' https://savriol.com/api/health/ready` | `{"status":"ok"} [200]`, and nothing but `status` | — | — |
| S3 | the same with `-H "Authorization: Bearer $CRON_SECRET"` | `{"status":"ok","db":"ok","redis":"ok","outboxLagSeconds":0}` | — | — |
| S4 | `curl -s -o /dev/null -w '%{http_code}' https://savriol.com/api/admin/leads`, and open `/admin` in a private window | `401`, and a redirect to `/admin/login` | — | — |
| S5 | Sign in as the first admin at `/admin/login` (`DEPLOY.md`, section 8), enrol TOTP, reach `/admin/leads` | lands on `/admin/security/setup` first, then the dashboard after TOTP | — | — |
| S6 | **Live contact form** (legacy path, today): submit one real message from a browser | success message shown, and the founder inbox gets the email | — | — |
| S6b | **Database intake** (after B4): submit one inquiry through the form | one row in `/admin/leads`; **both** emails arrive (visitor confirmation and founder notification); outbox row `done` | — | — |
| S7 | In `/admin/case-studies`, change a trivial field (a tag order), confirm the public page shows it, then change it back | the public page updates both times; the case study has 2 new revisions; version +2 | — | — |
| S8 | Open the received email's "Show original" | **SPF, DKIM and DMARC: PASS** | — | — |
| S9 | **Webhook** (after B5): send a test event from Resend, then check the inquiry's delivery status | the status changes to delivered; a repeat of the same event is ignored | — | — |
| S10 | `npm run check:headers -- https://savriol.com` | passes (HSTS, CSP, COOP, CORP, Permissions-Policy, Referrer-Policy) | — | — |
| S11 | Gate 4: `npx tsx scripts/api-smoke.ts` | N/A until the script exists | N/A | — |

N/A requires a written reason (for example S6b and S9: "scope decided in section 0: the form stays on the legacy route").

## 7. Watch for 30 minutes

**Production action:** read-only. **Go required:** `go 7`.

Poll readiness every minute (with the bearer) and keep Vercel's log view open, filtered to the production deployment.

```bash
while true; do date -u +%H:%M:%S; curl -s -w ' [%{http_code}]\n' -H "Authorization: Bearer $CRON_SECRET" https://savriol.com/api/health/ready; sleep 60; done
```

| Watch | Healthy | Act when |
|---|---|---|
| 5xx rate (Vercel logs, status ≥ 500) | none, or isolated | more than 1 in 100 requests, or any 500 on `/` or `/work/*` |
| Readiness | `ok`, `db: ok`, `redis: ok` | `degraded` twice in a row: read which check failed, then step 8 if it is the database |
| `outboxLagSeconds` | 0 to a few seconds | above 900 (readiness turns `degraded`): emails are not going out |
| 429 rate | near zero | a sudden burst: someone is hammering a form, or a key is misconfigured |
| Logs contain no personal data | no email addresses, names, message text, tokens or IPs | any appears: stop and treat it as an incident |

Outbox lag near zero over the window is part of the pass. A readiness that flips to `degraded` because Redis is down is the intended signal.

| Window (UTC) | 5xx | Readiness | Max outbox lag | 429s | PII in logs | By |
|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — |

## 8. Rollback

**Go required** for each action: `go 8a`, `go 8b`.

Decide by symptom. Prefer the smallest action that fixes it.

| Symptom | Action |
|---|---|
| The new deployment misbehaves (errors, a broken page, a bad variable) | **8a. Roll the app back.** Vercel, Deployments, the previous production deployment (recorded in step 5), **Instant Rollback**. No data change: the old code runs on the new schema because every migration is expand-only. |
| Data is wrong or damaged (a bad write, a bad seed, a failed migration) | **8b. Restore the database** from the `pre-launch-2026-12-14` branch (below), **then** redeploy the previous version. Last resort. |
| Only the outbox or email is failing | Fix forward: check `RESEND_API_KEY`, the sender domain and `outboxLagSeconds`; the cron and `after()` retry on their own. No rollback. |
| Someone has admin access who should not | Revoke sessions at `/admin/security`, rotate `BETTER_AUTH_SECRET` (signs everyone out), and treat it as an incident. |

**8a** notes: Instant Rollback in Vercel can stop the project's production domain from following new deployments automatically until you promote one again: check the domain setting afterwards.

**8b** notes: restoring discards **every** write since the restore point, including inquiries received after launch and `audit_logs` (append-only, so they cannot be replayed). Export anything you need first. The exact command is in `MIGRATIONS.md` ("Rollback": `neonctl branches restore production pre-launch-… --project-id <project-id>`). After it, run `npm run db:verify` and `npm run db:checksum` (`BACKUP.md`) and redeploy the previous version. This restore has not been drilled on Neon yet (B6): run the drill before launch.

| Time (UTC) | Action taken (8a / 8b / none) | Reason | Result | By |
|---|---|---|---|---|
| — | — | — | — | — |

## 9. Clean up after 7 stable days

**Production action:** deletes things. **Go required:** `go 9`. "Stable" means no rollback, no incident, and outbox lag near zero for 7 days. Date it was stable from: ____________

1. **Delete the snapshot branch:** `neonctl branches delete pre-launch-2026-12-14 --project-id <project-id>`. It holds a copy of production data.
2. **Delete any drill or preview branch** that is not the standing schema-only preview (`BACKUP.md`).
3. **Lift the freeze:** resume merges and dependency updates.
4. **Remove the compatibility re-exports** (a separate commit, `refactor(server): remove lib re-exports`, with tsc, lint and every suite green). Nine files in `lib/` re-export from `server/` and exist only so older imports keep working:

   `lib/redis.ts`, `lib/contact/schema.ts`, `lib/contact/send.ts`, `lib/security/client-key.ts`, `lib/security/rate-limit.ts`, `lib/security/request.ts`, `lib/telemetry/collect.ts`, `lib/telemetry/salt.ts`, `lib/telemetry/server-timing.ts`

   Move each importer to its `@/server/...` path first, then delete the file. The importers today are `proxy.ts`, `app/api/contact/route.ts`, `app/api/collect/route.ts`, `app/api/rum/route.ts`, `tests/unit/mock-redis.ts` and **`components/islands/RumReporter.tsx`, which is frozen UI**: that one needs you to lift the `ui-freeze-guard` and the change must be visually invisible.
5. **After the form is wired to `/api/inquiries`:** remove the legacy `/api/contact` route, `server/email/send-contact.ts`, and the legacy variables `CONTACT_FROM_EMAIL`, `CONTACT_TO_EMAIL` and `RATE_LIMIT_SECRET` (and their rows in `DEPLOY.md`).
6. Remove any temporary secret you made for the launch (a pulled `.env.local`, an owner URL in a shell history).

| Time (UTC) | Done | By |
|---|---|---|
| — | — | — |

---

## Gate 4 and the manual checklist

Status written 2026-12-13. A box is ticked only with evidence.

- [x] Each RLS denied test was shown to fail when its policy was deliberately loosened. Done in 4.3 (six policies widened one at a time) and 4.4 (five more boundaries); each run failed exactly the matching tests. Re-run if a policy changes.
- [ ] CI passes on the merge commit, including the integration and E2E jobs. **Not possible yet:** no pull request has run CI (B2), and there is no E2E job (B4).
- [ ] The backup drill was recorded with matching checksums. **Partly:** a local `pg_dump` and `pg_restore` rehearsal matched exactly (`BACKUP.md`); the Neon point-in-time drill has not been run (B6).
- [ ] Every item in `DEPLOY.md` is configured, and the first admin has TOTP enabled. **Not done** (B3).
- [ ] Production smoke tests passed. Logs show no personal data. Outbox lag stays near zero. **Not run.**

## Record of this launch

| | |
|---|---|
| Launch started | — |
| Launch finished | — |
| Final result | — |
| Rollbacks | — |
| Notes | — |
