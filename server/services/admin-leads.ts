import "server-only";
import { insertAudit } from "@/server/db/queries/audit";
import { adminList, getById, updateStatus, type Inquiry, type InquiryStatus } from "@/server/db/queries/inquiries";
import type { Cursor, Page } from "@/server/db/queries/keyset";
import { AppError } from "@/server/errors";
import { adminTx, type AdminIdentity } from "@/server/security/auth-guard";
import type { Tx } from "@/server/db/tx";

/**
 * Lead management for the admin. Everything runs through `adminTx`, which checks the admin and runs the queries as
 * app_admin. The audit metadata holds the old and new status and nothing else: never a name, an email or text.
 * The ip hash and user agent family are not part of what the admin sees.
 */

export type LeadSummary = {
  id: string;
  name: string;
  email: string;
  status: InquiryStatus;
  budget: string;
  projectType: string;
  version: number;
  createdAt: Date;
};

export type Lead = LeadSummary & {
  company: string | null;
  subject: string | null;
  timeline: string | null;
  message: string;
  source: string;
  utm: unknown;
  clientEmailStatus: string;
  founderEmailStatus: string;
  updatedAt: Date;
};

const summary = (row: Inquiry): LeadSummary => ({
  id: row.id,
  name: row.name,
  email: row.email,
  status: row.status,
  budget: row.budget,
  projectType: row.projectType,
  version: row.version,
  createdAt: row.createdAt,
});

const detail = (row: Inquiry): Lead => ({
  ...summary(row),
  company: row.company,
  subject: row.subject,
  timeline: row.timeline,
  message: row.message,
  source: row.source,
  utm: row.utm,
  clientEmailStatus: row.clientEmailStatus,
  founderEmailStatus: row.founderEmailStatus,
  updatedAt: row.updatedAt,
});

export type ListLeadsInput = { status?: InquiryStatus | undefined; cursor?: Cursor | null | undefined; limit?: number | undefined };

/** Newest first, optionally one status, keyset paginated. `nextCursor` is null on the last page. */
export function listLeads(input: ListLeadsInput = {}): Promise<Page<LeadSummary>> {
  return adminTx(async (tx) => {
    const page = await adminList(tx, input);
    return { rows: page.rows.map(summary), nextCursor: page.nextCursor };
  });
}

export function getLead(id: string): Promise<Lead | null> {
  return adminTx(async (tx) => {
    const row = await getById(tx, id);
    return row ? detail(row) : null;
  });
}

export type StatusChange = { id: string; expectedVersion: number; status: InquiryStatus };
export type StatusChangeResult = { id: string; status: InquiryStatus; version: number; changed: boolean };

/** The transaction body, separate from the admin check so it can be tested directly. */
export async function changeLeadStatus(tx: Tx, admin: AdminIdentity, change: StatusChange): Promise<StatusChangeResult> {
  const current = await getById(tx, change.id);
  if (!current) throw new AppError("NOT_FOUND");
  if (current.version !== change.expectedVersion) throw conflict();
  if (current.status === change.status) {
    return { id: current.id, status: current.status, version: current.version, changed: false };
  }

  const updated = await updateStatus(tx, change.id, change.expectedVersion, change.status);
  if (!updated) throw conflict();

  await insertAudit(tx, {
    actorType: "admin",
    actorId: admin.userId,
    action: "lead.status_changed",
    targetType: "inquiry",
    targetId: change.id,
    metadata: { from: current.status, to: change.status },
  });
  return { id: updated.id, status: updated.status, version: updated.version, changed: true };
}

const conflict = () => new AppError("CONFLICT", { publicMessage: "This lead changed, reload" });

/**
 * Changes a lead's status if it is still at `expectedVersion`; otherwise CONFLICT ("This lead changed, reload").
 * The change and its audit row commit together. There is no free-text note: audit metadata must stay free of
 * personal data, and a note is where it would end up.
 */
export function updateLeadStatus(change: StatusChange): Promise<StatusChangeResult> {
  return adminTx((tx, admin) => changeLeadStatus(tx, admin, change));
}
