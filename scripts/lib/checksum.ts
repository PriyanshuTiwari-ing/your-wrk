import { createHash } from "node:crypto";
import type { ClientBase } from "pg";

/**
 * Row counts and content checksums for the tables whose loss would hurt most, used to prove a restore
 * (docs/backend/BACKUP.md). No side effects on import; the CLI is scripts/db-checksum.ts.
 *
 * Everything is read in ONE read-only REPEATABLE READ transaction, so the three tables are hashed from the same
 * snapshot and the database cannot be changed by this code. The session time zone is pinned to UTC so the
 * same data hashes the same on any server.
 *
 * Per table: `rows` is the number of rows (all of them, or those older than the cutoff), `hashedRows` is how many
 * went into the hash (the newest `windowRows`), and `md5` is the md5 of the rows as JSON text, ordered by
 * primary key, one per line.
 */

export const WINDOW_ROWS = 10_000;

/** Fixed names, never user input: they are placed into SQL text. */
export const TABLES = [
  { name: "case_studies", pk: "id", time: "created_at" },
  { name: "inquiries", pk: "id", time: "created_at" },
  { name: "audit_logs", pk: "id", time: "occurred_at" },
] as const;

export type TableChecksum = { table: string; rows: number; hashedRows: number; md5: string };
export type ChecksumReport = { before: string | null; windowRows: number; tables: TableChecksum[]; overall: string };

export type ChecksumOptions = {
  /** Only rows created strictly before this instant (ISO 8601). Pins two databases to the same window. */
  before?: string | undefined;
  windowRows?: number | undefined;
};

/**
 * Every table forces row-level security, and the owner is subject to it unless the role can bypass it. A role
 * that cannot would read zero rows and print a checksum that looks fine and means nothing, so refuse it.
 */
export async function assertReadsEveryRow(client: ClientBase): Promise<void> {
  const { rows } = await client.query<{ rolsuper: boolean; rolbypassrls: boolean; current_user: string }>(
    "select rolsuper, rolbypassrls, current_user from pg_roles where rolname = current_user",
  );
  const role = rows[0];
  if (!role || (!role.rolsuper && !role.rolbypassrls)) {
    throw new Error(
      `the connected role (${role?.current_user ?? "unknown"}) cannot bypass row-level security, so it would read no rows. Use the owner role (a Neon owner has BYPASSRLS).`,
    );
  }
}

export function normalizeBefore(before: string | undefined): string | null {
  if (before === undefined) return null;
  const instant = new Date(before);
  if (Number.isNaN(instant.getTime())) throw new Error(`--before is not a valid timestamp: ${before}`);
  return instant.toISOString();
}

export async function checksumTables(client: ClientBase, options: ChecksumOptions = {}): Promise<ChecksumReport> {
  const before = normalizeBefore(options.before);
  const windowRows = options.windowRows ?? WINDOW_ROWS;
  if (!Number.isInteger(windowRows) || windowRows < 1) throw new Error("windowRows must be a positive integer");

  await assertReadsEveryRow(client);
  await client.query("begin read only isolation level repeatable read");
  try {
    await client.query("set local timezone = 'UTC'");
    const tables: TableChecksum[] = [];
    for (const { name, pk, time } of TABLES) {
      const filter = before === null ? "true" : `${time} < $2::timestamptz`;
      const params: unknown[] = before === null ? [windowRows] : [windowRows, before];
      const { rows } = await client.query<{ total: string; hashed: string; md5: string }>(
        `select
           (select count(*) from ${name} where ${filter}) as total,
           count(*) as hashed,
           md5(coalesce(string_agg(j, E'\\n' order by ${pk}), '')) as md5
         from (
           select ${pk}, row_to_json(w)::text as j
           from (select * from ${name} where ${filter} order by ${time} desc, ${pk} desc limit $1) w
         ) windowed`,
        params,
      );
      const row = rows[0];
      if (!row) throw new Error(`no result for ${name}`);
      tables.push({ table: name, rows: Number(row.total), hashedRows: Number(row.hashed), md5: row.md5 });
    }
    const overall = createHash("md5")
      .update(tables.map((t) => `${t.table}:${t.rows}:${t.hashedRows}:${t.md5}`).join("\n"))
      .digest("hex");
    return { before, windowRows, tables, overall };
  } finally {
    await client.query("rollback");
  }
}

export function formatReport(report: ChecksumReport, host: string): string {
  const lines = [
    `db:checksum host=${host} window=newest ${report.windowRows} rows per table${report.before ? ` before=${report.before}` : ""}`,
    ...report.tables.map(
      (t) => `${t.table.padEnd(13)} rows=${String(t.rows).padStart(7)} hashed=${String(t.hashedRows).padStart(6)} md5=${t.md5}`,
    ),
    `overall       md5=${report.overall}`,
  ];
  // The md5 of nothing is a valid-looking value, so two empty (or wrong) databases would "match".
  if (report.tables.every((t) => t.rows === 0)) {
    lines.push("WARNING: every table is empty, so this checksum proves nothing. Is this the right database, and is --before too early?");
  } else if (report.tables.some((t) => t.rows === 0)) {
    lines.push(`NOTE: ${report.tables.filter((t) => t.rows === 0).map((t) => t.table).join(", ")} has no rows in this window, so it is not being compared.`);
  }
  return lines.join("\n");
}
