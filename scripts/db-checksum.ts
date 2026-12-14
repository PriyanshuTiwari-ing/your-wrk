/**
 * Prints row counts and content checksums for case_studies, inquiries and audit_logs. Run via `npm run db:checksum`.
 * Used by the backup and restore drill (docs/backend/BACKUP.md): run it on production, on a restored branch, and compare.
 *
 *   npm run db:checksum                          newest 10,000 rows per table
 *   npm run db:checksum -- --before 2026-12-14T09:55:00Z   only rows created before that instant
 *   npm run db:checksum -- --json                machine-readable
 *
 * Connects with DATABASE_URL_MIGRATE (unpooled, owner role: same guard as db:migrate), so to check a branch put the
 * branch's URL in the shell: `DATABASE_URL_MIGRATE=<branch url> npm run db:checksum`. Read-only by construction
 * (one READ ONLY transaction). Prints the host, never the URL or any row content: only counts and md5 values.
 */
import pg from "pg";
import { checksumTables, formatReport } from "./lib/checksum";
import { readOwnerUrl } from "./owner-url";

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const { value, host } = readOwnerUrl("db:checksum");

async function main(): Promise<void> {
  const client = new pg.Client({ connectionString: value });
  try {
    await client.connect();
    const report = await checksumTables(client, { before: option("--before") });
    console.log(process.argv.includes("--json") ? JSON.stringify({ host, ...report }, null, 2) : formatReport(report, host));
  } catch (error) {
    console.error("db:checksum: failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => undefined);
  }
}

void main();
