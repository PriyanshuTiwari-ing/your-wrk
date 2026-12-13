import "server-only";
import { sql, type AnyColumn, type SQL } from "drizzle-orm";
import { AppError } from "@/server/errors";

/**
 * Keyset pagination helpers shared by the query modules. A cursor is the (created_at, id) of the last
 * row of the previous page. It comes from a client, so it is validated before it reaches SQL, and it is
 * still passed as bound parameters.
 *
 * created_at keeps microseconds in Postgres but a JS Date keeps milliseconds, so the cursor timestamp is
 * produced and compared as a string with six fractional digits. Going through Date would skip or repeat rows.
 */

export type Cursor = { createdAt: string; id: string };

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

/** Returns the cursor if it is well formed, null if there is none, and throws VALIDATION otherwise. */
export function parseCursor(cursor: Cursor | null | undefined): Cursor | null {
  if (cursor === null || cursor === undefined) return null;
  const { createdAt, id } = cursor as Partial<Cursor>;
  const valid =
    typeof id === "string" &&
    UUID.test(id) &&
    typeof createdAt === "string" &&
    ISO_UTC.test(createdAt) &&
    !Number.isNaN(Date.parse(createdAt));
  if (!valid) {
    throw new AppError("VALIDATION", { publicMessage: "That page cursor is not valid.", details: { cursor: "Invalid cursor." } });
  }
  return { createdAt, id: id.toLowerCase() };
}

/** Clamps a requested page size to 1..MAX_PAGE_SIZE. Anything that is not a finite number gets the default. */
export function clampLimit(limit: number | undefined, max: number = MAX_PAGE_SIZE): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.max(Math.trunc(limit), 1), max);
}

/** `created_at` as an ISO string with microseconds, for building the next cursor. */
export function cursorTimestamp(createdAt: AnyColumn): SQL<string> {
  return sql<string>`to_char(${createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

/** The rows that come after `cursor` in (created_at desc, id desc) order. */
export function afterCursor(createdAt: AnyColumn, id: AnyColumn, cursor: Cursor): SQL {
  return sql`(${createdAt}, ${id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`;
}

export type Page<T> = { rows: T[]; nextCursor: Cursor | null };

/** Splits the limit+1 rows fetched into a page and the cursor of its last row. */
export function toPage<T>(fetched: { row: T; ts: string; id: string }[], limit: number): Page<T> {
  const pageRows = fetched.slice(0, limit);
  const last = pageRows[pageRows.length - 1];
  const nextCursor = fetched.length > limit && last ? { createdAt: last.ts, id: last.id } : null;
  return { rows: pageRows.map((r) => r.row), nextCursor };
}
