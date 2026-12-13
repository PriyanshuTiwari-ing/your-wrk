/**
 * Compares the migrations recorded in the database (drizzle.__drizzle_migrations) with the files in
 * drizzle/. Run via `npm run db:verify`; exits 1 on any mismatch. It reports migration names and
 * hashes, never the connection string.
 *
 * Checked, per journal entry: it has been applied (a row with the same timestamp), and the applied row's
 * hash is the SHA-256 of the file as it is now (so a file edited after it was applied is caught: the
 * migrator itself never re-reads an applied migration). Also checked: no applied row lacks a file.
 */
import { readFileSync } from "node:fs";
import pg from "pg";
import { compareMigrations, type JournalEntry, type AppliedRow } from "./compare-migrations";
import { readOwnerUrl } from "./owner-url";

const FOLDER = "./drizzle";
const { value, host } = readOwnerUrl("db:verify");

async function main(): Promise<void> {
  const journal = JSON.parse(readFileSync(`${FOLDER}/meta/_journal.json`, "utf8")) as { entries: JournalEntry[] };
  const pool = new pg.Pool({ connectionString: value, max: 1 });
  try {
    const applied = await pool
      .query<AppliedRow>("select hash, created_at::text from drizzle.__drizzle_migrations order by created_at")
      .then((result) => result.rows)
      .catch(() => null);
    if (applied === null) {
      console.error(`db:verify: host=${host} has no drizzle.__drizzle_migrations table: nothing is applied.`);
      process.exitCode = 1;
      return;
    }
    const problems = compareMigrations(journal.entries, applied);
    if (problems.length > 0) {
      for (const problem of problems) console.error(`db:verify: ${problem}`);
      console.error(`db:verify: host=${host} MISMATCH (${problems.length})`);
      process.exitCode = 1;
      return;
    }
    console.log(`db:verify: host=${host} ok, ${journal.entries.length} migrations applied and unchanged`);
  } catch (error) {
    console.error("db:verify: failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
