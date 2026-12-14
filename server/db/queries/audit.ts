import "server-only";
import { auditLogs } from "../schema/index";
import type { Tx } from "@/server/db/tx";

/**
 * Audit trail writes. The table is append-only (a trigger rejects UPDATE, DELETE and TRUNCATE) and each
 * role may insert only its own actor type: app_anon 'anonymous', app_worker 'system', app_admin 'admin'
 * with actor_id equal to the transaction's user id. No RETURNING, because app_anon cannot read the table.
 *
 * `metadata` must not hold personal data (no email, name, message text or IP). Services enforce that.
 */

export type AuditEntry = {
  actorType: "admin" | "anonymous" | "system";
  actorId?: string | null | undefined;
  action: string;
  targetType?: string | null | undefined;
  targetId?: string | null | undefined;
  /** Left out, a trigger fills it from the transaction's app.request_id. */
  requestId?: string | null | undefined;
  metadata?: Record<string, string | number | boolean | null> | undefined;
};

export async function insertAudit(tx: Tx, entry: AuditEntry): Promise<void> {
  await tx.insert(auditLogs).values({
    actorType: entry.actorType,
    actorId: entry.actorId ?? null,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    requestId: entry.requestId ?? null,
    metadata: entry.metadata ?? {},
  });
}
