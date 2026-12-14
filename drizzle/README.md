# drizzle/

SQL migrations for the Postgres database. drizzle-kit generates them from the schema in `server/db/schema/`, and they are committed. The workflow, the rules and the reasons are in [`docs/backend/MIGRATIONS.md`](../docs/backend/MIGRATIONS.md).

## Layout

| Path | What it is |
|---|---|
| `NNNN_<name>.sql` | One migration, numbered in the order it was generated. |
| `meta/_journal.json` | The ordered list of migrations, each with a timestamp (`when`). The migrator reads this file. |
| `meta/NNNN_snapshot.json` | The schema as it stood after each migration. drizzle-kit compares the schema against the latest one. |

## Generated files are never hand-edited

Do not edit, rename, reorder or delete anything in this folder by hand, and never edit a migration after it has been merged or applied anywhere. The migrator decides what is pending from the journal's timestamps alone and never reads an applied file again, so an edited migration silently does nothing on every database that already ran it, and the databases drift apart. Change the schema and generate a new migration instead.

A migration that exists only on your branch and has not been applied anywhere can be discarded with `npx drizzle-kit drop`. It asks which migration to remove, deletes its `.sql` file and its snapshot, and rewrites the journal. Snapshots chain to the one before them, so always remove the newest migration first. It does not touch any database. Then generate the migration again.

## Custom SQL migrations

Row-level security policies, grants, role setup, data backfills and anything else the TypeScript schema cannot express go in a custom migration:

```bash
npx drizzle-kit generate --custom --name <name>
```

This creates an empty numbered `.sql` file together with its journal and snapshot entries. Write the SQL in it once, before it is applied. After that it is a regular migration and is never edited. Separate statements with `--> statement-breakpoint`: the migrator sends each piece to the database as a single statement.

## Commands

| Command | What it does |
|---|---|
| `npm run db:generate` | Generate a migration from schema changes. Pass `-- --name <name>` to name it. |
| `npm run db:check` | Check the migration folder for inconsistencies. Makes no database connection. |
| `npm run db:migrate` | Apply pending migrations (the script arrives in step 1.7). |

All of them read `DATABASE_URL_MIGRATE` through `drizzle.config.ts`; see `.env.example`.
