import "server-only";
import { and, asc, eq, inArray, lt, lte, or, sql } from "drizzle-orm";
import { outboxEvents } from "../schema/index";
import { clampLimit } from "./keyset";
import type { Tx } from "@/server/db/tx";

/**
 * Transactional outbox. A service calls `enqueue` in the same transaction as the change it announces
 * (app_anon may insert only status 'pending', attempts 0, and cannot read the table back). The worker
 * (app_worker) claims due events, performs the side effect outside any transaction, then records the result.
 */

export type OutboxEvent = typeof outboxEvents.$inferSelect;

export type NewOutboxEvent = {
  eventType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  /** Left out, a trigger fills it from the transaction's app.request_id. */
  requestId?: string | null | undefined;
};

/** Longest error text stored. Keep it to an error code or class, never a message that may hold personal data. */
const MAX_ERROR_LENGTH = 500;
const MAX_CLAIM = 50;

/** Inserts a pending event. No RETURNING (anon cannot read it back), so the id is generated here and returned. */
export async function enqueue(tx: Tx, event: NewOutboxEvent): Promise<string> {
  const id = crypto.randomUUID();
  await tx.insert(outboxEvents).values({
    id,
    eventType: event.eventType,
    aggregateId: event.aggregateId,
    payload: event.payload,
    requestId: event.requestId ?? null,
  });
  return id;
}

/** An event left in 'processing' longer than this was abandoned by a crashed worker, and is claimed again. */
export const STUCK_AFTER_MINUTES = 10;

/**
 * Locks up to `limit` due events (`for update skip locked`, so two workers never take the same one), marks
 * them 'processing', counts the attempt (`attempts + 1`) and returns them. Due means pending with
 * `next_attempt_at` reached, or 'processing' for more than 10 minutes (a crashed worker's leftovers). Counting
 * the attempt at claim time means an event that keeps crashing its worker still ends up dead.
 */
export async function claimBatch(tx: Tx, limit: number): Promise<OutboxEvent[]> {
  const size = clampLimit(limit, MAX_CLAIM);
  const due = await tx
    .select({ id: outboxEvents.id })
    .from(outboxEvents)
    .where(
      or(
        and(eq(outboxEvents.status, "pending"), lte(outboxEvents.nextAttemptAt, sql`now()`)),
        and(
          eq(outboxEvents.status, "processing"),
          lt(outboxEvents.updatedAt, sql`now() - make_interval(mins => ${STUCK_AFTER_MINUTES})`),
        ),
      ),
    )
    .orderBy(asc(outboxEvents.nextAttemptAt))
    .limit(size)
    .for("update", { skipLocked: true });
  if (due.length === 0) return [];
  return tx
    .update(outboxEvents)
    .set({ status: "processing", attempts: sql`${outboxEvents.attempts} + 1` })
    .where(
      inArray(
        outboxEvents.id,
        due.map((row) => row.id),
      ),
    )
    .returning();
}

const processing = (id: string) => and(eq(outboxEvents.id, id), eq(outboxEvents.status, "processing"));

export async function markDone(tx: Tx, id: string): Promise<boolean> {
  const rows = await tx.update(outboxEvents).set({ status: "done", lastError: null }).where(processing(id)).returning({ id: outboxEvents.id });
  return rows.length > 0;
}

/** Puts a failed event back to 'pending' to be tried again at `nextAttemptAt`. */
export async function markRetry(
  tx: Tx,
  id: string,
  attempts: number,
  nextAttemptAt: Date,
  lastError: string,
): Promise<boolean> {
  const rows = await tx
    .update(outboxEvents)
    .set({ status: "pending", attempts, nextAttemptAt, lastError: lastError.slice(0, MAX_ERROR_LENGTH) })
    .where(processing(id))
    .returning({ id: outboxEvents.id });
  return rows.length > 0;
}

/** Gives up on an event after its last attempt. */
export async function markDead(tx: Tx, id: string, attempts: number, lastError: string): Promise<boolean> {
  const rows = await tx
    .update(outboxEvents)
    .set({ status: "dead", attempts, lastError: lastError.slice(0, MAX_ERROR_LENGTH) })
    .where(processing(id))
    .returning({ id: outboxEvents.id });
  return rows.length > 0;
}
