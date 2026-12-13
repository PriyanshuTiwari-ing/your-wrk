import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { compareMigrations, type AppliedRow, type JournalEntry } from "../../scripts/compare-migrations";

const journal = (JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: JournalEntry[] }).entries;
const sha = (tag: string) => createHash("sha256").update(readFileSync(`drizzle/${tag}.sql`).toString()).digest("hex");
const applied = (): AppliedRow[] => journal.map((e) => ({ hash: sha(e.tag), created_at: String(e.when) }));

describe("db:verify comparison", () => {
  it("agrees when every journal entry is applied with the file's hash", () => {
    assert.deepEqual(compareMigrations(journal, applied()), []);
  });

  it("reports a migration that is not applied", () => {
    const rows = applied().slice(0, -1);
    assert.deepEqual(compareMigrations(journal, rows), [`not applied: ${journal.at(-1)?.tag}`]);
  });

  it("reports a file edited after it was applied", () => {
    const rows = applied();
    rows[1] = { hash: "0".repeat(64), created_at: rows[1]?.created_at ?? "" };
    assert.deepEqual(compareMigrations(journal, rows), [`edited after it was applied: ${journal[1]?.tag}`]);
  });

  it("reports an applied row that has no file", () => {
    const rows = [...applied(), { hash: "f".repeat(64), created_at: "1" }];
    const [problem] = compareMigrations(journal, rows);
    assert.match(problem ?? "", /^applied but no file/);
  });
});
