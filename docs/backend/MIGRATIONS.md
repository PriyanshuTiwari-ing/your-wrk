# Database migrations

How the schema changes safely. Nothing has been applied to any database yet; the tooling and the rules are in place before the first table (step 1.4). The script `db:migrate` exists (step 1.7); `db:seed` arrives in step 1.12.

## The four rules

### 1. Forward-only

drizzle-kit generates forward SQL only, and so does this project: there are no down migrations. A mistake is fixed by a **new** migration that corrects it. A migration that has been merged or applied anywhere is never edited, renamed, reordered or deleted (see [Why applied migrations are immutable](#how-migrations-are-applied-and-what-follows-from-it)). For disaster recovery, Neon can restore a branch to an earlier point in time within the project's history-retention window (check the window on the current plan); that is a recovery tool, not a rollback step in the normal workflow.

### 2. Expand, migrate the code, contract

A migration runs **before** the new application version takes traffic, so the **previous** version is still running against the new schema while it rolls out. Every migration must therefore be compatible with the code that is already deployed. Changes that are not (renames, drops, type changes, new `NOT NULL` without a default) are split across releases:

1. **Expand.** A migration adds the new structure alongside the old: new tables, new nullable or defaulted columns, new indexes. The running code keeps working.
2. **Migrate the code.** Deploy code that uses the new structure, writing to both where needed. Backfill existing rows (a custom migration, or a batched job for large tables) and verify the data.
3. **Contract.** Only once no running version uses the old structure, a **separate, later** migration removes it.

A rename is therefore: add the new column, backfill, switch the code over, drop the old column, in three releases and never in one migration. Reverting the application is safe at every step except after contract.

### 3. Every migration is reviewed as SQL before it is applied

Reviewers read the generated `.sql` file, not only the TypeScript schema diff: the SQL is what runs. The migration is committed together with the schema change that produced it. The checklist is below.

### 4. Apply to a Neon branch first

A migration is applied to a throwaway Neon branch before production, in this order:

1. In Neon, create a branch of the production branch, so the data has the real shape.
2. Put **that branch's** direct (unpooled) connection string for the owner role in `.env.local` as `DATABASE_URL_MIGRATE`.
3. Apply the migration with `npm run db:migrate`.
4. Verify: run the application and the tests against the branch (the app roles' pooled connection strings for the branch), and look at `select * from drizzle.__drizzle_migrations`.
5. Apply to production the same way, with the production owner URL supplied only by the deploy pipeline or the shell for that one command. It is never saved in `.env.local`.
6. Delete the branch. A branch holds a copy of the parent's data, so one made from production holds real personal data: keep access narrow and do not leave it lying around.

## Workflow

1. Change the schema in `server/db/schema/`.
2. `npm run db:generate -- --name <what_it_does>`. For anything the schema cannot express (policies, grants, roles, backfills): `npx drizzle-kit generate --custom --name <name>` and write the SQL by hand, once, before it is applied.
3. Read the generated SQL against the checklist.
4. Commit the schema change and the migration files together.
5. `npm run db:check`. The unit tests also run it and check the folder's invariants.
6. Apply to a Neon branch, verify, then to production (rule 4).

A migration that exists only on your branch can be discarded with `npx drizzle-kit drop` (newest first, because snapshots chain to the one before them) and generated again. Never use `drizzle-kit push` against a shared database: it changes the schema without a migration file, a review or a journal entry.

## Review checklist

- **Is it compatible with the code that is deployed now?** If not, split it (rule 2).
- **Is anything destroyed or changed in place?** `DROP`, `TRUNCATE`, `RENAME`, `ALTER COLUMN ... TYPE`, `SET NOT NULL`, a new unique constraint. Each needs a plan, and a drop belongs in the contract step.
- **Does it rewrite or scan a whole table?** Those statements hold locks while they run. A new column with a constant default is cheap; changing a column's type or adding `NOT NULL` is not.
- **Grants and row-level security for every new table.** The application connects as a login role with no table privileges of its own and switches to a group role per transaction (`docs/backend/AUDIT.md`, "Database access layer").
- **No secrets.** Never put a password or token in a migration: a role is created without one, and its password is set outside version control.
- **Only statements that can run in a transaction** (see below): no `CREATE INDEX CONCURRENTLY`, no `VACUUM`.
- **Custom files separate statements with `--> statement-breakpoint`.**

## How migrations are applied, and what follows from it

Read from the installed `drizzle-orm` 0.45.4 (`migrator.js`, `pg-core/dialect.js`):

- **Tracking table:** `drizzle.__drizzle_migrations` (schema `drizzle`), created automatically with `id`, `hash` and `created_at`.
- **What is pending:** the migrator reads only the **last** applied row, ordered by `created_at`, and applies every journal entry whose `when` is greater than it. It does not compare hashes. Two consequences:
  - **Applied migrations are immutable.** An edited migration is silently ignored on every database that already ran it.
  - **Timestamps must keep increasing.** A migration whose `when` is earlier than the latest applied one is **silently skipped**. If another migration was merged to `main` after yours was generated, drop yours (`npx drizzle-kit drop`) and generate it again, so it sorts last.
- **One transaction:** all pending migrations of a run execute in a single transaction, so a failure rolls back the whole run. It also means statements that cannot run inside a transaction block (`CREATE INDEX CONCURRENTLY`, `VACUUM`) cannot be used in a migration. A test fails on `CONCURRENTLY`.
- **Statement splitting:** each file is split on `--> statement-breakpoint` and each piece is sent as one statement.
- **A journal is required:** the migrator throws if `drizzle/meta/_journal.json` is missing. `drizzle-kit generate` on the empty schema produced the current one, with no entries.

## Connections

- Migrations run **only as the owner role over the unpooled connection**, `DATABASE_URL_MIGRATE`. The running application never reads it (a test checks this), and the roles behind the pooled `DATABASE_URL` and `DATABASE_URL_AUTH` are designed to have no privileges to change the schema.
- `drizzle.config.ts` refuses a missing value, a value that is not a `postgresql://` URL, a pooled host (one containing `-pooler`) and the `savriol_app` and `savriol_auth` login roles. None of its messages contains the value, which holds a password.
- It also loads `.env.local` when present, with variables already set in the shell winning, as `npm run env:check` does. Keep `.env.local` pointed at a development branch, never at production.

## Row-level security and anonymous inserts

Every table in `public` has row-level security enabled **and forced** (`0004_rls_policies`), with default-deny policies per role. Forced RLS applies to the table owner too, except for superusers, which always bypass it. A role with no policy for a command sees no rows and can change none.

**Consequence for services:** `app_anon` has no SELECT policy on `inquiries` or `outbox_events` (and no SELECT privilege on them). An `INSERT ... RETURNING` needs SELECT access to the returned row, so it fails with `permission denied`. For anonymous inserts:

- Generate the id in the service with `crypto.randomUUID()` and pass it in the insert.
- Never use `INSERT ... RETURNING` (or `.returning()` in Drizzle) inside an `app_anon` transaction.
- Anonymous inserts must satisfy the policy check: an inquiry has `status = 'new'` and `version = 1`; an outbox event has `status = 'pending'` and `attempts = 0`; an audit row has `actor_type = 'anonymous'`.

The policies for the Better Auth tables are created only when the `savriol_auth` login role exists. On a database where it did not exist when `0004` ran, those tables stay fully denied; create the role and add the policies in a new migration.

## Seeding

`npm run db:seed` loads the case studies from `data/portfolio.ts` using the mapping in `tests/unit/content-mapping.ts`. It is idempotent: `ON CONFLICT (slug) DO NOTHING`, so a second run reports `inserted 0` and an edit made in the admin is never overwritten. It seeds no users and no admins. It connects as the owner (`DATABASE_URL_MIGRATE`, unpooled, same checks as `db:migrate`) and writes as `app_admin` inside one transaction, so row-level security applies. The owner created `app_admin`, so it holds ADMIN OPTION but not the right to `SET ROLE` to it (PostgreSQL 16); the transaction grants itself that right and revokes it again before committing. `data/seed-fallback.ts` re-exports the same content for the runtime fallback.

## Rollback

There are no down migrations (rule 1), so undoing a bad migration means restoring the database to how it was and then moving forward with a corrected migration. Neon makes the restore cheap, if the safety point is made **before** the migration runs.

**a. Before every production migration**, create a Neon branch from production named `pre-migrate-<date>` (for example `pre-migrate-2026-12-14`). It is instant and copy-on-write. Record the branch id and the time in the release notes or the deploy ticket. A branch copies the data, so it holds real personal data: keep access narrow and delete it once the migration has proved itself.

**b. If the migration fails or misbehaves**, restore production to that branch, or to a point in time just before the migration started, then redeploy the previous application version:

```bash
neonctl branches restore production pre-migrate-2026-12-14 --project-id <project-id>
```

The restore itself is proved by the drill in [BACKUP.md](BACKUP.md) (`npm run db:checksum` before and after). The same restore is available in the Neon console (Branches, Restore). Point-in-time restore works inside the project's history-retention window; check the window on the current plan. A restore also discards every write made after the restore point, such as inquiries submitted in the meantime, so restore only when the damage is worse than losing them, and say so in the incident notes. Afterwards run `npm run db:verify` against the restored database: it must exit 0 with the migration list you expect.

**c. Schema fixes go forward.** Fix the mistake in a **new** migration. Never edit, rename, reorder or delete a migration that has been applied anywhere; the migrator skips an edited file silently. `npm run db:verify` compares the files in `drizzle/` with `drizzle.__drizzle_migrations` and exits 1 if a migration is not applied, was edited after it was applied, or was applied but has no file. Run it after every migration and in the deploy pipeline.

**d. Destructive changes use expand/contract across two deploys** (rule 2): deploy 1 adds the new structure and the code that uses it; deploy 2, once nothing reads the old structure, removes it. The restore above is then only needed for the expand step, which is additive and rarely needs it.

**Never practise on production.** A rollback is practised on the development branch only:

1. Create a branch of the development branch (the safety point), or note the current time.
2. Generate a throwaway custom migration (`npx drizzle-kit generate --custom --name scratch_test`), for example `ALTER TABLE "case_studies" ADD COLUMN "scratch_test" text;`, and apply it with `npm run db:migrate`. `npm run db:verify` exits 0.
3. Restore the development branch to the safety point. `\d case_studies` shows no `scratch_test` column.
4. Delete the throwaway `.sql` file, its `meta/NNNN_snapshot.json` and its entry in `meta/_journal.json` **before committing**, so it never reaches git. `npm run db:verify` exits 0 again.

## Where things live

| Path | What it is |
|---|---|
| `drizzle.config.ts` | drizzle-kit configuration: schema `./server/db/schema/index.ts`, output `./drizzle`, `strict` and `verbose` on. |
| `drizzle/` | The generated migrations and their journal (`drizzle/README.md`). |
| `server/db/schema/` | The schema. Files here import only `drizzle-orm` and each other with relative paths: drizzle-kit loads them outside Next.js, so the `@/` alias and `server-only` do not work. |
| `tests/unit/migrations.unit.ts` | The checks for the config, the folder's invariants, `drizzle-kit check` and these docs. |
