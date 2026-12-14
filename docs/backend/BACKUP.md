# Backup and restore

A backup you have never restored is a hope. This page is the procedure for proving the data comes back, and the record of each time it was proved.

## What protects the data

| Layer | Covers | Recovers to | Independent of Neon? |
|---|---|---|---|
| Neon history (point-in-time restore, branches) | the whole database | any moment inside the history window | no |
| Logical dump (`pg_dump`, optional, below) | the whole database | the moment of the dump | yes |
| Cloudflare R2 | the media files | not covered by either layer above | n/a |

A database restore brings back `media_assets` **rows**, not the files they point to. A file deleted from R2 is gone unless the bucket has versioning, which is a separate setting. Redis holds only counters and a cache of sessions (sessions are stored in the database too), so nothing needs restoring there.

## Restore window

Neon keeps change history for a configurable **history window**; a restore can target any moment inside it. The limit depends on the plan (Neon's published limits, checked 2026-12-13):

| Plan | Longest window | Default |
|---|---|---|
| Free | 6 hours (and 1 GB of history) | 6 hours |
| Launch | 7 days | 1 day |
| Scale | 30 days | 1 day |

**The plan this project runs on, and the window it is set to, are not recorded here: fill them in** (Neon console, project Settings, history window). The default on a paid plan is only 1 day, so raise it to match how long you could take to notice a bad write. Everything older than the window needs the logical dump. The drill below targets "5 minutes ago", which works on every plan.

Sources: [History window](https://neon.com/docs/postgres/backup-restore/history-window), [Backups](https://neon.com/docs/postgres/backup-restore/backups). Neon changes plans and limits, and the console value is the authority.

## The checksum

`npm run db:checksum` (`scripts/db-checksum.ts`) prints, for `case_studies`, `inquiries` and `audit_logs`: the row count, how many rows were hashed, and an md5 of those rows as JSON text ordered by primary key. It hashes the newest 10,000 rows of each table. An `overall` md5 summarises the three lines.

```
db:checksum host=localhost window=newest 10000 rows per table before=2026-12-13T09:52:09.000Z
case_studies  rows=      3 hashed=     3 md5=3d02eb74ddcc2f01fc70e5aa84ad8c56
inquiries     rows=    125 hashed=   125 md5=4dbe656161801dc4c0f59ad3b029a970
audit_logs    rows=    303 hashed=   303 md5=82a8119b742d2d7af16fc9b35cd6ab46
overall       md5=2c62936990f53a95b25bafe94339a2ec
```

- **Connection.** `DATABASE_URL_MIGRATE`: unpooled, owner role, same guard as `db:migrate`. To check another database put its URL in the shell: `DATABASE_URL_MIGRATE='<branch owner url>' npm run db:checksum`.
- **Read-only.** One `READ ONLY` `REPEATABLE READ` transaction, so production cannot be changed by it and the three tables come from one snapshot. A test records every statement it sends.
- **Only counts and md5 values are printed**, plus the host name. No URL, no row content.
- **`--before <ISO time>`** counts and hashes only rows created before that instant. **Always pass it when comparing a live database with a restore**: without it, the rows created during the gap make a correct restore look wrong. `--json` prints the same as JSON.
- **It refuses a role that cannot bypass row-level security.** Every table forces RLS, so such a role would read zero rows and print a checksum that looks fine and means nothing. A Neon owner role normally has it (it is a member of `neon_superuser`); if the tool refuses your owner URL, check that the URL is the owner's and not `savriol_app`'s.
- **It warns when a table is empty.** The md5 of nothing is a valid-looking value, and two empty or wrong databases would "match". `WARNING: every table is empty` means the check proved nothing.
- **Limits.** Only the newest 10,000 rows per table are hashed (the count covers all rows); an older row that changed is not seen. `audit_logs` is append-only, so for it the window is the part that matters. Content of other tables (`user`, `account`, `outbox_events`, `case_study_revisions`, media) is not hashed.

## The drill

Run it **monthly, after any change to the database's backup settings, and before launch.** About 15 minutes. It reads production and changes nothing there.

Needs: `neonctl` logged in, the project id, and the owner connection string of production in your own shell (never in a file that is committed, never in CI logs).

**a. Checksum production.** Read-only. Pick the cutoff `T` now, in UTC, and save the output.

```bash
T=$(date -u -d '5 minutes ago' +%Y-%m-%dT%H:%M:%SZ)
DATABASE_URL_MIGRATE='<production owner url, unpooled>' npm run db:checksum -- --before "$T" | tee production.txt
```

**b. Branch production as it was at `T`.**

```bash
neonctl branches create --project-id <project-id> --name drill-$(date -u +%F) --parent "production@$T"
```

(`--parent <branch>@<timestamp>` selects a point in time. Confirm the syntax with `neonctl branches create --help`, which is the authority.) Get the branch's **unpooled owner** connection string from the console (Connect, role `savriol_owner`, pooling off) or `neonctl connection-string`.

**c. Checksum the branch with the same cutoff and compare.**

```bash
DATABASE_URL_MIGRATE='<branch owner url, unpooled>' npm run db:checksum -- --before "$T" | tee branch.txt
diff <(tail -n +2 production.txt) <(tail -n +2 branch.txt) && echo IDENTICAL
```

(The first line names the host, which differs by design.) With the same `--before`, the output must be **identical**: counts, hashed rows and every md5. Rows created in the 5 minutes since `T` are excluded on both sides. Also check that the `overall` line is not the warning about empty tables.

**d. Delete the branch.** It holds a copy of production, personal data included.

```bash
neonctl branches delete drill-$(date -u +%F) --project-id <project-id>
```

**If they differ**, the restore path is not trustworthy: do not rely on it. Find out which table differs (the per-table md5), check that the branch really was made at `T` and that `--before` was the same on both, then repeat. Open an incident for the first genuine difference.

Record every drill in the log below: date, who, window, counts, overall md5, result.

## Optional: a nightly logical backup

Neon history is the main defence. A `pg_dump` kept elsewhere protects against what history cannot: a mistake noticed after the window, or the loss of the Neon project or account.

```bash
pg_dump --format=custom --no-owner "$DATABASE_URL_MIGRATE" --file "savriol-$(date -u +%F).dump"
```

- **Use the unpooled owner URL** and a `pg_dump` whose major version is **at least the server's** (an older client refuses a newer server). The dump holds every table, the `drizzle` migration history and the grants and policies.
- **Treat the file as the most sensitive thing you own.** It contains personal data (inquiries), password hashes and two-factor secrets (the auth tables). Encrypt it before it leaves the machine (for example with `age`), upload it to a **private** R2 bucket with no public access, and give the uploading credential write-only rights on that bucket. Never commit one.
- **Run it from a scheduled job that has its own secrets** (a separate workflow or the host's scheduler), not from `backend.yml`, which by design uses no secrets.
- **Retention: 30 days**, by an R2 lifecycle rule on the bucket:

```json
{ "Rules": [ { "ID": "expire-dumps-30d", "Status": "Enabled", "Filter": { "Prefix": "" }, "Expiration": { "Days": 30 } } ] }
```

- **Restore test, monthly,** into a scratch Neon branch (so the monthly drill and this test are one session):

```bash
pg_restore --no-owner --exit-on-error --dbname "<scratch branch owner url>" savriol-<date>.dump
DATABASE_URL_MIGRATE='<scratch branch owner url>' npm run db:checksum -- --before <time of the dump>
```

  Restoring needs the database empty, and the roles `app_anon`, `app_admin`, `app_worker`, `savriol_app` and `savriol_auth` to exist first (they belong to the cluster, not the database; see `MIGRATIONS.md`). Compare against the checksum taken just before the dump.

## After a real restore

- Rows written after the restore point are gone, **including `audit_logs`** (append-only, so there is no replaying them).
- Outbox events that were `pending` at the restore point will be sent again, and some of those emails may already have gone out. Resend de-duplicates by idempotency key only for 24 hours.
- Restored branches hold the same sessions: sign every admin out (`/admin/security`, revoke all) if the cause was a leak.
- Run `npm run db:verify` against the restored database (migration history), then `npm run db:checksum`.

## Drill log

| Date | Kind | Source | Counts (case_studies / inquiries / audit_logs) | Overall md5 | Result |
|---|---|---|---|---|---|
| 2026-12-13 | **Local rehearsal** of the logical path: `pg_dump --format=custom --no-owner` then `pg_restore` into a scratch database, Postgres 17 container, real migrations, real `db:seed`, 120 synthetic inquiries (Unicode, JSON, NULLs, microsecond timestamps) | container | 3 / 125 / 303 | `2c62936990f53a95b25bafe94339a2ec` | **Identical** at the backup point, with 5 inquiries and 3 audit rows added to the source afterwards (ignored by `--before`). Controls: without `--before` the source differs; changing one character in one restored inquiry changed that table's md5. Policies (35), grants (63), triggers (14), force-RLS tables (14) and applied migrations (7) match. |
| _not yet run_ | **Neon point-in-time drill** against the development branch (steps a to d) | Neon | | | Needs Neon access, which the session that wrote this did not have. Run it, and add the row. |
| _not yet run_ | **Neon point-in-time drill** against production | Neon | | | After the development drill passes. |

The local rehearsal proves the checksum tool and the logical backup and restore path. It does **not** prove Neon's branching or the project's history window; that is what the two empty rows are for.
