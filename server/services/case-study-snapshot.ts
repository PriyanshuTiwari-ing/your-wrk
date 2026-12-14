import "server-only";
import type { CaseStudy } from "@/server/db/queries/case-studies";

/** Pure helpers of the case-study CMS, apart from the service so they can be tested without a request. */

/** The fields a revision stores and a rollback restores: the editable content. Not the publication state. */
export const RESTORED_FIELDS = [
  "slug",
  "title",
  "summary",
  "clientName",
  "year",
  "domain",
  "role",
  "isSample",
  "visual",
  "displayOrder",
  "techTags",
  "content",
  "coverMediaId",
  "liveUrl",
  "repoUrl",
  "demoUrl",
] as const satisfies readonly (keyof CaseStudy)[];

/** True for PostgreSQL's unique_violation, however many layers the driver and the ORM wrapped it in. */
export function isUniqueViolation(error: unknown): boolean {
  for (let current: unknown = error, depth = 0; current && depth < 5; depth += 1) {
    if (typeof current === "object" && "code" in current && (current as { code?: unknown }).code === "23505") return true;
    current = typeof current === "object" ? (current as { cause?: unknown }).cause : undefined;
  }
  return false;
}

/** The whole row as a revision stores it. Dates become ISO strings, since the snapshot is JSON. */
export function snapshotOf(row: CaseStudy): Record<string, unknown> {
  return {
    ...Object.fromEntries(RESTORED_FIELDS.map((field) => [field, row[field]])),
    status: row.status,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    version: row.version,
  };
}

/** The content fields of an input, as the row stores them (blank optionals become null, content an object). */
