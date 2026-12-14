/**
 * Applies pending drizzle migrations as the owner role. Run via `npm run db:migrate`.
 * Reads DATABASE_URL_MIGRATE only, never the runtime DATABASE_URL. Refuses pooled endpoints and the
 * application login roles. Logs each applied migration and exits non-zero on error. Never prints the URL.
 */
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { readOwnerUrl } from "./owner-url";

const FOLDER = "./drizzle";

const { value, host } = readOwnerUrl("db:migrate");

const journal = JSON.parse(readFileSync(`${FOLDER}/meta/_journal.json`, "utf8")) as {
  entries: { tag: string }[];
};

async function main(): Promise<void> {
  const pool = new pg.Pool({ connectionString: value, max: 1 });
  try {
    const applied = await pool
      .query<{ n: number }>("select count(*)::int as n from drizzle.__drizzle_migrations")
      .then((r) => r.rows[0]?.n ?? 0)
      .catch(() => 0);
    console.log(`db:migrate: host=${host} applied=${applied} total=${journal.entries.length}`);
    await migrate(drizzle(pool), { migrationsFolder: FOLDER });
    for (const entry of journal.entries.slice(applied)) {
      console.log(`db:migrate: applied ${entry.tag}`);
    }
    console.log("db:migrate: up to date");
  } catch (error) {
    console.error("db:migrate: failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
