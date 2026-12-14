import "server-only";
import { insertAudit } from "@/server/db/queries/audit";
import {
  adminGet,
  adminListOrdered,
  getRevision,
  insert,
  insertRevision,
  listRevisions as listRevisionRows,
  softDelete,
  updateWithVersion,
  type CaseStudy,
  type CaseStudyPatch,
  type NewCaseStudy,
} from "@/server/db/queries/case-studies";
import { AppError } from "@/server/errors";
import { adminTx, freshAdminTx, type AdminIdentity } from "@/server/security/auth-guard";
import { RESTORED_FIELDS, isUniqueViolation, snapshotOf } from "@/server/services/case-study-snapshot";
import { CaseStudyInput, type CaseStudyUpdateInput } from "@/shared/validators/case-study";
import type { Tx } from "@/server/db/tx";

/**
 * The case-study CMS. Every mutation is one `adminTx`: the row (with optimistic concurrency), a revision holding
 * the whole new row, and an audit entry commit together. Content is structured data, never HTML. The audit
 * metadata holds ids, versions and field names only.
 *
 * What a mutation reports back: the ids and slugs the caller must invalidate in the cache after the commit
 * (the new slug, and the old one when it changed), because `updateTag` belongs in the Server Action.
 */

export type CaseStudyChange = { id: string; slug: string; previousSlug: string | null; version: number; status: CaseStudy["status"] };

export type Revision = { version: number; createdAt: Date; createdBy: string | null; title: string; status: string };

const conflict = () => new AppError("CONFLICT", { publicMessage: "This case study changed, reload" });
const slugTaken = () => new AppError("CONFLICT", { publicMessage: "Slug already used", details: { slug: "Slug already used" } });

const toFields = (input: CaseStudyInput): Omit<NewCaseStudy, "status" | "publishedAt"> => ({
  slug: input.slug,
  title: input.title,
  summary: input.summary,
  visual: input.visual,
  clientName: input.clientName ?? null,
  year: input.year ?? null,
  domain: input.domain ?? null,
  role: input.role ?? null,
  isSample: input.isSample ?? false,
  displayOrder: input.displayOrder ?? 0,
  techTags: input.techTags ?? [],
  content: (input.content ?? {}) as NewCaseStudy["content"],
  coverMediaId: input.coverMediaId ?? null,
  liveUrl: input.liveUrl ?? null,
  repoUrl: input.repoUrl ?? null,
  demoUrl: input.demoUrl ?? null,
});

const toNew = (input: CaseStudyInput): NewCaseStudy => ({
  ...toFields(input),
  status: input.status ?? "draft",
  publishedAt: input.status === "published" ? new Date() : null,
});

async function record(tx: Tx, admin: AdminIdentity, row: CaseStudy, action: string, extra: Record<string, string | number | boolean | null> = {}) {
  await insertRevision(tx, { caseStudyId: row.id, version: row.version, snapshot: snapshotOf(row), createdBy: admin.userId });
  await insertAudit(tx, {
    actorType: "admin",
    actorId: admin.userId,
    action,
    targetType: "case_study",
    targetId: row.id,
    metadata: { version: row.version, ...extra },
  });
}

const changeOf = (row: CaseStudy, previousSlug: string | null = null): CaseStudyChange => ({
  id: row.id,
  slug: row.slug,
  previousSlug: previousSlug !== null && previousSlug !== row.slug ? previousSlug : null,
  version: row.version,
  status: row.status,
});

async function load(tx: Tx, id: string): Promise<CaseStudy> {
  const row = await adminGet(tx, id);
  if (!row || row.deletedAt) throw new AppError("NOT_FOUND");
  return row;
}

/** Applies `patch` if the row is still at `expectedVersion`; throws NOT_FOUND, a version CONFLICT or a slug CONFLICT. */
async function apply(tx: Tx, id: string, expectedVersion: number, patch: CaseStudyPatch): Promise<{ before: CaseStudy; after: CaseStudy }> {
  const before = await load(tx, id);
  if (before.version !== expectedVersion) throw conflict();
  try {
    const after = await updateWithVersion(tx, id, expectedVersion, patch);
    if (!after) throw conflict();
    return { before, after };
  } catch (error) {
    if (isUniqueViolation(error)) throw slugTaken();
    throw error;
  }
}

/* ---- transaction bodies (separate from the admin check, so they can be tested directly) ---- */

export async function createIn(tx: Tx, admin: AdminIdentity, input: CaseStudyInput): Promise<CaseStudyChange> {
  let row: CaseStudy;
  try {
    row = await insert(tx, toNew(input));
  } catch (error) {
    if (isUniqueViolation(error)) throw slugTaken();
    throw error;
  }
  await record(tx, admin, row, "case_study.created");
  return changeOf(row);
}

export async function updateIn(tx: Tx, admin: AdminIdentity, id: string, input: Omit<CaseStudyUpdateInput, "expectedVersion">, expectedVersion: number): Promise<CaseStudyChange> {
  const patch: CaseStudyPatch = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    (patch as Record<string, unknown>)[key] = value;
  }
  // Publishing through an edit keeps the same rule as `publish`: a published row has a date.
  if (patch.status === "published") patch.publishedAt = new Date();
  const { before, after } = await apply(tx, id, expectedVersion, patch);
  await record(tx, admin, after, "case_study.updated", { fields: Object.keys(input).filter((key) => key !== "expectedVersion").sort().join(",").slice(0, 200) });
  return changeOf(after, before.slug);
}

async function setStatus(tx: Tx, admin: AdminIdentity, id: string, expectedVersion: number, status: CaseStudy["status"], action: string) {
  const current = await load(tx, id);
  const patch: CaseStudyPatch = { status };
  if (status === "published" && !current.publishedAt) patch.publishedAt = new Date();
  const { after } = await apply(tx, id, expectedVersion, patch);
  await record(tx, admin, after, action);
  return changeOf(after);
}

export const publishIn = (tx: Tx, admin: AdminIdentity, id: string, v: number) => setStatus(tx, admin, id, v, "published", "case_study.published");
export const unpublishIn = (tx: Tx, admin: AdminIdentity, id: string, v: number) => setStatus(tx, admin, id, v, "draft", "case_study.unpublished");
export const archiveIn = (tx: Tx, admin: AdminIdentity, id: string, v: number) => setStatus(tx, admin, id, v, "archived", "case_study.archived");

export async function softDeleteIn(tx: Tx, admin: AdminIdentity, id: string, expectedVersion: number): Promise<CaseStudyChange> {
  const before = await load(tx, id);
  if (before.version !== expectedVersion) throw conflict();
  const after = await softDelete(tx, id, expectedVersion);
  if (!after) throw conflict();
  await record(tx, admin, after, "case_study.deleted");
  return changeOf(after);
}

/**
 * Restores the editable fields of an older revision as a new version: nothing in the history is overwritten, and
 * the publication state stays as it is. The snapshot is validated again before it is written.
 */
export async function rollbackIn(tx: Tx, admin: AdminIdentity, id: string, expectedVersion: number, toVersion: number): Promise<CaseStudyChange> {
  const revision = await getRevision(tx, id, toVersion);
  if (!revision) throw new AppError("NOT_FOUND");
  const parsed = CaseStudyInput.safeParse({
    ...Object.fromEntries(RESTORED_FIELDS.map((field) => [field, (revision.snapshot as Record<string, unknown>)[field]])),
  });
  if (!parsed.success) throw new AppError("VALIDATION", { publicMessage: "That revision can't be restored." });
  const { before, after } = await apply(tx, id, expectedVersion, toFields(parsed.data));
  await record(tx, admin, after, "case_study.rolled_back", { toVersion });
  return changeOf(after, before.slug);
}

/* ---- public API of the service ---- */

export const createCaseStudy = (input: CaseStudyInput) => adminTx((tx, admin) => createIn(tx, admin, input));
export const updateCaseStudy = (id: string, expectedVersion: number, input: Omit<CaseStudyUpdateInput, "expectedVersion">) =>
  adminTx((tx, admin) => updateIn(tx, admin, id, input, expectedVersion));
export const publishCaseStudy = (id: string, expectedVersion: number) => adminTx((tx, admin) => publishIn(tx, admin, id, expectedVersion));
export const unpublishCaseStudy = (id: string, expectedVersion: number) => adminTx((tx, admin) => unpublishIn(tx, admin, id, expectedVersion));
export const archiveCaseStudy = (id: string, expectedVersion: number) => adminTx((tx, admin) => archiveIn(tx, admin, id, expectedVersion));
/** Deleting needs a fresh session (see server/auth/policy.ts). */
export const softDeleteCaseStudy = (id: string, expectedVersion: number) => freshAdminTx((tx, admin) => softDeleteIn(tx, admin, id, expectedVersion));
export const rollbackCaseStudy = (id: string, expectedVersion: number, toVersion: number) =>
  adminTx((tx, admin) => rollbackIn(tx, admin, id, expectedVersion, toVersion));

export const listCaseStudies = () => adminTx((tx) => adminListOrdered(tx));

export function getCaseStudy(id: string): Promise<CaseStudy | null> {
  return adminTx(async (tx) => {
    const row = await adminGet(tx, id);
    return row && !row.deletedAt ? row : null;
  });
}

export function listRevisions(id: string): Promise<Revision[]> {
  return adminTx(async (tx) => {
    const rows = await listRevisionRows(tx, id);
    return rows.map((row) => {
      const snapshot = row.snapshot as { title?: unknown; status?: unknown };
      return {
        version: row.version,
        createdAt: row.createdAt,
        createdBy: row.createdBy,
        title: typeof snapshot.title === "string" ? snapshot.title : "",
        status: typeof snapshot.status === "string" ? snapshot.status : "",
      };
    });
  });
}
