/**
 * Applies drizzle migrations using the owner role.
 * Reads DATABASE_URL_MIGRATE only (never the runtime DATABASE_URL).
 * Run via `npm run db:migrate`, which loads .env.local.
 */
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const MIGRATIONS_FOLDER = "./drizzle";

function fail(message: string): never {
  console.error(`db:migrate: ${message}`);
  process.exit(1);
}

// eslint-disable-next-line no-restricted-properties -- standalone CLI, outside Next
const url = process.env["DATABASE_URL_MIGRATE"];
if (!url) fail("DATABASE_URL_MIGRATE is not set.");

let host: string;
try {
  host = new URL(url).hostname;
} catch {
  fail("DATABASE_URL_MIGRATE is not a valid URL.");
}
if (host.includes("-pooler")) {
  fail(`refusing to run on a pooled endpoint (${host}). Use the unpooled (direct) owner URL.`);
}

const journal = JSON.parse(readFileSync(`${MIGRATIONS_FOLDER}/meta/_journal.json`, "utf8")) as {
  entries: { tag: string }[];
};

const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  const db = drizzle(pool);
  const before = await pool
    .query<{ n: number }>(`select count(*)::int as n from drizzle.__drizzle_migrations`)
    .then((r) => r.rows[0]?.n ?? 0)
    .catch(() => 0);
  console.log(`db:migrate: host=${host} applied=${before} total=${journal.entries.length}`);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  for (const e of journal.entries.slice(before)) {
    console.log(`db:migrate: applied ${e.tag}`);
  }
  console.log("db:migrate: up to date");
} catch (error) {
  console.error("db:migrate: failed", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
