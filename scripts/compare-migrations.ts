import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/** One entry of drizzle/meta/_journal.json. */
export type JournalEntry = { tag: string; when: number };
/** One row of drizzle.__drizzle_migrations (created_at is a bigint, so it arrives as text). */
export type AppliedRow = { hash: string; created_at: string };

/** The same hash drizzle's migrator stores: SHA-256 of the whole .sql file. */
function fileHash(folder: string, tag: string): string {
  return createHash("sha256").update(readFileSync(`${folder}/${tag}.sql`).toString()).digest("hex");
}

/** Describes every difference between the journal and the applied rows. Empty means they agree. */
export function compareMigrations(entries: JournalEntry[], applied: AppliedRow[], folder = "./drizzle"): string[] {
  const problems: string[] = [];
  const byTime = new Map(applied.map((row) => [Number(row.created_at), row]));
  for (const entry of entries) {
    const row = byTime.get(entry.when);
    if (!row) problems.push(`not applied: ${entry.tag}`);
    else if (row.hash !== fileHash(folder, entry.tag)) problems.push(`edited after it was applied: ${entry.tag}`);
    byTime.delete(entry.when);
  }
  for (const row of byTime.values()) {
    problems.push(`applied but no file in ${folder}/: ${row.hash.slice(0, 12)} (created_at ${row.created_at})`);
  }
  return problems;
}
