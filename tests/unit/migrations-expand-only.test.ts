import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Zero-downtime launches (docs/backend/LAUNCH.md) rest on every migration being expand-only: the previous
 * application version must keep working on the new schema, so a rollback of the app never needs a rollback of the
 * data. A migration that drops, renames, retypes or tightens something belongs to the second deploy of an
 * expand/contract pair (docs/backend/MIGRATIONS.md, rule 2) and needs a deliberate, reviewed entry in ALLOWED.
 */

const dir = path.join(import.meta.dirname, "../../drizzle");
const migrations = readdirSync(dir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => ({ name, sql: readFileSync(path.join(dir, name), "utf8").replace(/--[^\n]*/g, "") }));

/** `file: pattern name` entries that are knowingly allowed. Empty: nothing has needed one. */
const ALLOWED: readonly string[] = [];

/** Each rule carries a statement it must catch, so a rule that silently matches nothing cannot pass. */
const DESTRUCTIVE: readonly { name: string; pattern: RegExp; example: string }[] = [
  { name: "DROP TABLE / SCHEMA / TYPE / INDEX / COLUMN / CONSTRAINT / POLICY / TRIGGER", pattern: /\bDROP\s+(TABLE|SCHEMA|TYPE|INDEX|COLUMN|CONSTRAINT|POLICY|TRIGGER|FUNCTION|VIEW)\b/i, example: "DROP TABLE x;" },
  { name: "ALTER TABLE ... DROP", pattern: /\bALTER\s+TABLE\b[^;]*\bDROP\b/i, example: 'ALTER TABLE "x" DROP COLUMN y;' },
  { name: "RENAME", pattern: /\bRENAME\b/i, example: 'ALTER TABLE "x" RENAME COLUMN a TO b;' },
  { name: "ALTER COLUMN ... TYPE", pattern: /\bALTER\s+COLUMN\b[^;]*\bTYPE\b/i, example: 'ALTER TABLE "x" ALTER COLUMN a SET DATA TYPE int;' },
  { name: "SET NOT NULL on an existing column", pattern: /\bSET\s+NOT\s+NULL\b/i, example: 'ALTER TABLE "x" ALTER COLUMN a SET NOT NULL;' },
  { name: "ADD COLUMN ... NOT NULL without a DEFAULT", pattern: /\bADD\s+COLUMN\b(?![^;]*\bDEFAULT\b)[^;]*\bNOT\s+NULL\b/i, example: 'ALTER TABLE "x" ADD COLUMN a text NOT NULL;' },
  { name: "TRUNCATE statement", pattern: /(^|;)\s*TRUNCATE\b/i, example: 'TRUNCATE TABLE "x";' },
  { name: "DELETE FROM", pattern: /\bDELETE\s+FROM\b/i, example: 'DELETE FROM "x";' },
  { name: "UPDATE of existing rows", pattern: /(^|;)\s*UPDATE\s+["a-z_.]+\s+SET\b/i, example: 'UPDATE "x" SET a = 1;' },
  { name: "REVOKE", pattern: /\bREVOKE\s+(?!ALL ON ALL (TABLES|SEQUENCES) IN SCHEMA public FROM PUBLIC)/i, example: 'REVOKE SELECT ON "x" FROM app_anon;' },
  { name: "ALTER TYPE ... DROP / RENAME VALUE", pattern: /\bALTER\s+TYPE\b[^;]*\b(DROP|RENAME)\b/i, example: "ALTER TYPE t RENAME VALUE 'a' TO 'b';" },
];

/** Statements that must NOT trip any rule: additive changes, and the trigger that blocks truncation. */
const FINE: readonly string[] = [
  'ALTER TABLE "x" ADD COLUMN "subject" text;',
  'ALTER TABLE "x" ADD COLUMN a int NOT NULL DEFAULT 0;',
  'CREATE TRIGGER t BEFORE TRUNCATE ON "audit_logs" FOR EACH STATEMENT EXECUTE FUNCTION f();',
  'CREATE POLICY p ON "x" FOR SELECT TO app_anon USING (true);',
  'GRANT SELECT ON "x" TO app_anon;',
];

describe("migrations are expand-only", () => {
  it("finds the migrations (guards the test itself)", () => {
    expect(migrations.length).toBeGreaterThanOrEqual(7);
  });

  for (const { name, pattern } of DESTRUCTIVE) {
    it(`no migration uses: ${name}`, () => {
      const hits = migrations
        .filter(({ name: file, sql }) => pattern.test(sql) && !ALLOWED.includes(`${file}: ${name}`))
        .map(({ name: file }) => file);
      expect(hits, `${name} found in ${hits.join(", ")}: split it into expand and contract deploys, or add a reviewed ALLOWED entry`).toEqual([]);
    });
  }

  it.each(DESTRUCTIVE)("the rule for $name really catches its example (so a pass means something)", ({ pattern, example }) => {
    expect(pattern.test(example)).toBe(true);
  });

  it.each(FINE)("no rule flags additive SQL: %s", (sql) => {
    for (const { name, pattern } of DESTRUCTIVE) expect(pattern.test(sql), name).toBe(false);
  });
});
