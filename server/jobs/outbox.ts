import "server-only";
import { z } from "@/shared/zod";
import { insertAudit } from "@/server/db/queries/audit";
import { getById, setEmailStatus, type EmailStatusField, type Inquiry } from "@/server/db/queries/inquiries";
import { claimBatch, markDead, markDone, markRetry, type OutboxEvent } from "@/server/db/queries/outbox";
import { withTx } from "@/server/db/tx";
import type { SendEmailResult } from "@/server/email/send";
import { logger } from "@/server/log/logger";

/**
 * The outbox worker. `processOutboxOnce` claims due events, does the slow work (email) outside any
 * transaction, then records the outcome in a short transaction of its own.
 *
 * Safe to run twice at once and to crash at any point:
 *  - claiming uses `for update skip locked`, so two runs never hold the same event;
 *  - an event left 'processing' by a crash is claimed again after 10 minutes, and each claim counts as an attempt;
 *  - every email has a stable Resend idempotency key, so a repeat send delivers once, and an email already
 *    recorded as 'sent' is not attempted again.
 *
 * Logs name only counts and error codes: never recipients, bodies or provider messages.
 */

export const MAX_ATTEMPTS = 8;
const BACKOFF_CAP_MINUTES = 60;
const CONCURRENCY = 5;

export type OutboxCounts = { claimed: number; done: number; retried: number; dead: number };

/** The email sends, injectable so the worker can be tested without Resend. */
export type OutboxDeps = {
  sendClientConfirmation: (inquiry: Inquiry) => Promise<SendEmailResult>;
  sendFounderNotification: (inquiry: Inquiry) => Promise<SendEmailResult>;
  /** The clock and the randomness behind the backoff. */
  now?: () => number;
  random?: () => number;
};

async function defaultDeps(): Promise<OutboxDeps> {
  // Loaded on first use: the templates are TSX, which only the Next build (and tsx) can load.
  const emails = await import("@/server/jobs/inquiry-emails");
  return { sendClientConfirmation: emails.sendClientConfirmation, sendFounderNotification: emails.sendFounderNotification };
}

/** 2^attempts minutes, capped at 60, with +-20% jitter. `attempts` counts this try (1 on the first). */
export function backoffMs(attempts: number, random: () => number = Math.random): number {
  const minutes = Math.min(2 ** attempts, BACKOFF_CAP_MINUTES);
  const jitter = 1 + (random() * 2 - 1) * 0.2;
  return Math.round(minutes * 60_000 * jitter);
}

type Outcome =
  | { kind: "done" }
  | { kind: "retry"; reason: string }
  | { kind: "dead"; reason: string; failed: EmailStatusField[] };

const Payload = z.object({ inquiryId: z.uuid() });

const FIELDS = {
  client: "clientEmailStatus",
  founder: "founderEmailStatus",
} as const satisfies Record<string, EmailStatusField>;

async function handleInquiryCreated(event: OutboxEvent, deps: OutboxDeps): Promise<Outcome> {
  const payload = Payload.safeParse(event.payload);
  if (!payload.success) return { kind: "dead", reason: "bad_payload", failed: [] };

  const inquiry = await withTx({ role: "app_worker", requestId: event.requestId ?? undefined }, (tx) =>
    getById(tx, payload.data.inquiryId),
  );
  if (!inquiry) return { kind: "dead", reason: "inquiry_not_found", failed: [] };

  // Network calls, outside any transaction. An email already recorded as sent is not attempted again.
  const [client, founder] = await Promise.all([
    inquiry.clientEmailStatus === "sent" ? null : deps.sendClientConfirmation(inquiry),
    inquiry.founderEmailStatus === "sent" ? null : deps.sendFounderNotification(inquiry),
  ]);

  const results: [EmailStatusField, SendEmailResult | null][] = [
    [FIELDS.client, client],
    [FIELDS.founder, founder],
  ];
  const sent = results.filter(([, result]) => result?.ok).map(([field]) => field);
  const failures = results.flatMap(([field, result]) => (result && !result.ok ? [{ field, ...result }] : []));

  // Record what was sent even when the other email failed, so a retry does not repeat it.
  if (sent.length > 0) {
    await withTx({ role: "app_worker", requestId: event.requestId ?? undefined }, async (tx) => {
      for (const field of sent) await setEmailStatus(tx, inquiry.id, field, "sent");
    });
  }

  if (failures.length === 0) return { kind: "done" };
  const reason = failures.map((failure) => failure.reason).join(",");
  if (failures.some((failure) => !failure.retryable)) {
    return { kind: "dead", reason, failed: failures.map((failure) => failure.field) };
  }
  if (event.attempts >= MAX_ATTEMPTS) {
    return { kind: "dead", reason, failed: failures.map((failure) => failure.field) };
  }
  return { kind: "retry", reason };
}

async function handle(event: OutboxEvent, deps: OutboxDeps): Promise<Outcome> {
  if (event.eventType === "inquiry.created") return handleInquiryCreated(event, deps);
  return { kind: "dead", reason: "unknown_event_type", failed: [] };
}

/** Records the outcome in its own short transaction. */
async function settle(event: OutboxEvent, outcome: Outcome, deps: OutboxDeps): Promise<void> {
  const now = deps.now ?? Date.now;
  const requestId = event.requestId ?? undefined;
  await withTx({ role: "app_worker", requestId }, async (tx) => {
    if (outcome.kind === "done") {
      await markDone(tx, event.id);
    } else if (outcome.kind === "retry") {
      const next = new Date(now() + backoffMs(event.attempts, deps.random));
      await markRetry(tx, event.id, event.attempts, next, outcome.reason);
    } else {
      for (const field of outcome.failed) await setEmailStatus(tx, event.aggregateId, field, "failed");
      await markDead(tx, event.id, event.attempts, outcome.reason);
      await insertAudit(tx, {
        actorType: "system",
        action: "outbox.dead",
        targetType: "outbox_event",
        targetId: event.id,
        requestId: event.requestId,
        metadata: { eventType: event.eventType, attempts: event.attempts, reason: outcome.reason.slice(0, 200) },
      });
    }
  });
}

async function processOne(event: OutboxEvent, deps: OutboxDeps): Promise<Outcome["kind"]> {
  let outcome: Outcome;
  try {
    outcome = await handle(event, deps);
  } catch (error) {
    // A database error while loading or recording: try again later (or die at the limit). Name only.
    const reason = `internal_${error instanceof Error ? error.name : "error"}`;
    outcome = event.attempts >= MAX_ATTEMPTS ? { kind: "dead", reason, failed: [] } : { kind: "retry", reason };
  }
  try {
    await settle(event, outcome, deps);
  } catch {
    // Left 'processing': it is claimed again after 10 minutes, and the emails are idempotent.
    logger.warn("outbox: could not record an outcome");
  }
  return outcome.kind;
}

/** Claims up to `limit` due events, handles them (a few at a time) and records each outcome. */
export async function processOutboxOnce(options: { limit: number }, injected?: OutboxDeps): Promise<OutboxCounts> {
  const counts: OutboxCounts = { claimed: 0, done: 0, retried: 0, dead: 0 };
  try {
    const events = await withTx({ role: "app_worker" }, (tx) => claimBatch(tx, options.limit));
    counts.claimed = events.length;
    if (events.length === 0) return counts;
    const deps = injected ?? (await defaultDeps());
    for (let start = 0; start < events.length; start += CONCURRENCY) {
      const kinds = await Promise.all(events.slice(start, start + CONCURRENCY).map((event) => processOne(event, deps)));
      for (const kind of kinds) {
        if (kind === "done") counts.done += 1;
        else if (kind === "retry") counts.retried += 1;
        else counts.dead += 1;
      }
    }
  } catch (error) {
    logger.warn({ errorName: error instanceof Error ? error.name : "error" }, "outbox: run failed");
  }
  return counts;
}
