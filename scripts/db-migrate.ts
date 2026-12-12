/**
 * Applies pending drizzle migrations as the owner role. Run via `npm run db:migrate`.
 * Reads DATABASE_URL_MIGRATE only, never the runtime DATABASE_URL. Refuses pooled endpoints and the
 * application login roles. Logs each applied migration and exits non-zero on error. Never prints the URL.
 */
import { existsSync, readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const FOLDER = "./drizzle";

function fail(message: string): never {
  console.error(`db:migrate: ${message}`);
  process.exit(1);
}

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// eslint-disable-next-line no-restricted-properties -- standalone CLI, outside Next
const value = process.env["DATABASE_URL_MIGRATE"];
if (!value) fail("DATABASE_URL_MIGRATE is not set (unpooled owner URL, see .env.example).");

let url: URL;
try {
  url = new URL(value);
} catch {
  fail("DATABASE_URL_MIGRATE is not a valid URL.");
}
if (/-pooler(\.|$)/.test(url.hostname)) {
  fail(`refusing to run on a pooled endpoint (${url.hostname}). Use the unpooled owner URL.`);
}
if (["savriol_app", "savriol_auth"].includes(decodeURIComponent(url.username))) {
  fail("DATABASE_URL_MIGRATE uses an application login role; migrations run as the owner role.");
}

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
    console.log(`db:migrate: host=${url.hostname} applied=${applied} total=${journal.entries.length}`);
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
