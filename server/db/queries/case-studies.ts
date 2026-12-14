import "server-only";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { caseStudies, caseStudyRevisions } from "../schema/index";
import { afterCursor, clampLimit, cursorTimestamp, parseCursor, toPage, type Cursor, type Page } from "./keyset";
import type { Tx } from "@/server/db/tx";

/**
 * Case-study queries. Every function takes the transaction `withTx` opened, so each one runs as the role
 * that transaction switched to, and row-level security applies. None of them picks a role.
 *
 * Which role can call what: the public reads run as app_anon (RLS shows published, not-deleted rows only);
 * everything else runs as app_admin. `version` and `updated_at` are maintained by database triggers, so
 * patches never set them.
 */

export type CaseStudy = typeof caseStudies.$inferSelect;
export type NewCaseStudy = Omit<
  typeof caseStudies.$inferInsert,
  "id" | "version" | "createdAt" | "updatedAt" | "deletedAt"
>;
export type CaseStudyPatch = Partial<NewCaseStudy>;
export type NewRevision = typeof caseStudyRevisions.$inferInsert;

const published = and(eq(caseStudies.status, "published"), isNull(caseStudies.deletedAt));

/** Published case studies in display order, for the index and the sitemap. */
export function listPublished(tx: Tx): Promise<CaseStudy[]> {
  return tx
    .select()
    .from(caseStudies)
    .where(published)
    .orderBy(asc(caseStudies.displayOrder), asc(caseStudies.id));
}

export async function getPublishedBySlug(tx: Tx, slug: string): Promise<CaseStudy | null> {
  const rows = await tx
    .select()
    .from(caseStudies)
    .where(and(eq(caseStudies.slug, slug), published))
    .limit(1);
  return rows[0] ?? null;
}

/** Admin list, newest first, without soft-deleted rows. */
export async function adminList(tx: Tx, cursor?: Cursor | null, limit?: number): Promise<Page<CaseStudy>> {
  const after = parseCursor(cursor);
  const size = clampLimit(limit);
  const fetched = await tx
    .select({ row: caseStudies, ts: cursorTimestamp(caseStudies.createdAt), id: caseStudies.id })
    .from(caseStudies)
    .where(and(isNull(caseStudies.deletedAt), after ? afterCursor(caseStudies.createdAt, caseStudies.id, after) : undefined))
    .orderBy(desc(caseStudies.createdAt), desc(caseStudies.id))
    .limit(size + 1);
  return toPage(fetched, size);
}

/** One case study by id, including drafts and soft-deleted rows. */
export async function adminGet(tx: Tx, id: string): Promise<CaseStudy | null> {
  const rows = await tx.select().from(caseStudies).where(eq(caseStudies.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function insert(tx: Tx, data: NewCaseStudy): Promise<CaseStudy> {
  const rows = await tx.insert(caseStudies).values(data).returning();
  const row = rows[0];
  if (!row) throw new Error("case_studies insert returned no row");
  return row;
}

/**
 * Optimistic concurrency: applies `patch` only if the row is still at `expectedVersion` and not deleted.
 * Returns the updated row (its version is now expectedVersion + 1), or null when nothing matched, which
 * the service reports as a version conflict (or not found, after checking adminGet).
 */
export async function updateWithVersion(
  tx: Tx,
  id: string,
  expectedVersion: number,
  patch: CaseStudyPatch,
): Promise<CaseStudy | null> {
  const changes = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
  if (Object.keys(changes).length === 0) {
    throw new Error("updateWithVersion needs at least one field to change");
  }
  const rows = await tx
    .update(caseStudies)
    .set(changes)
    .where(and(eq(caseStudies.id, id), eq(caseStudies.version, expectedVersion), isNull(caseStudies.deletedAt)))
    .returning();
  return rows[0] ?? null;
}

/** Stores a snapshot of the case study at one version. A repeat for the same version violates the unique key. */
export async function insertRevision(tx: Tx, revision: NewRevision): Promise<void> {
  await tx.insert(caseStudyRevisions).values(revision);
}

/** Soft delete with the same version check as an update. Returns the row, or null on a conflict. */
export async function softDelete(tx: Tx, id: string, expectedVersion: number): Promise<CaseStudy | null> {
  const rows = await tx
    .update(caseStudies)
    .set({ deletedAt: sql`now()` })
    .where(and(eq(caseStudies.id, id), eq(caseStudies.version, expectedVersion), isNull(caseStudies.deletedAt)))
    .returning();
  return rows[0] ?? null;
}

export type Revision = typeof caseStudyRevisions.$inferSelect;

/** Every case study that is not soft-deleted, in display order, for the CMS list. */
export function adminListOrdered(tx: Tx): Promise<CaseStudy[]> {
  return tx
    .select()
    .from(caseStudies)
    .where(isNull(caseStudies.deletedAt))
    .orderBy(asc(caseStudies.displayOrder), asc(caseStudies.createdAt), asc(caseStudies.id));
}

/** The revisions of one case study, newest first. */
export function listRevisions(tx: Tx, caseStudyId: string): Promise<Revision[]> {
  return tx
    .select()
    .from(caseStudyRevisions)
    .where(eq(caseStudyRevisions.caseStudyId, caseStudyId))
    .orderBy(desc(caseStudyRevisions.version));
}

export async function getRevision(tx: Tx, caseStudyId: string, version: number): Promise<Revision | null> {
  const rows = await tx
    .select()
    .from(caseStudyRevisions)
    .where(and(eq(caseStudyRevisions.caseStudyId, caseStudyId), eq(caseStudyRevisions.version, version)))
    .limit(1);
  return rows[0] ?? null;
}
