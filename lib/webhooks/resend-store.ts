import "server-only";

/**
 * Persistence for Resend delivery events. This is the one seam between the
 * webhook and the database, and the database layer (Postgres, `withTx`,
 * `webhook_receipts`, `setEmailStatus`, audit) does not exist in this repository
 * yet, so the store is unconfigured: the route verifies the request and then
 * answers 503, which makes Resend retry. It never answers 200 for an event it
 * could not record.
 *
 * To wire it up, replace `resendEventStore` with an implementation of
 * `ResendEventStore`. It must do ALL of this in ONE transaction as role
 * `app_worker`, so a failure rolls the receipt back and a retry is processed:
 *
 *   1. INSERT INTO webhook_receipts (provider, event_id) VALUES ('resend', $eventId)
 *      ON CONFLICT DO NOTHING; if no row was inserted, return "duplicate" (nothing else runs).
 *   2. If `status` is not null: setEmailStatus(inquiryId, kind, status).
 *   3. INSERT an audit row (actor: system) for the event.
 *   4. Return "applied".
 *
 * No outbound calls inside it: the webhook must answer within the request.
 */

/** Delivery outcomes the site acts on. Every other Resend event type is acknowledged and ignored. */
export type EmailDeliveryStatus = "delivered" | "bounced" | "complained";

export type ResendEvent = {
  /** The svix-id of the delivery. Stable across Resend's retries of the same event: the dedupe key. */
  eventId: string;
  /** The Resend event type, e.g. "email.bounced". */
  type: string;
  emailId: string;
  status: EmailDeliveryStatus;
  /** From the tags set when the email was sent. Null when the email was not sent for an inquiry. */
  inquiryId: string | null;
  kind: string | null;
};

export type ResendEventStore = {
  recordOnce(event: ResendEvent): Promise<"applied" | "duplicate">;
};

/** Replace with the database-backed implementation (see above). */
export const resendEventStore: ResendEventStore | null = null;
