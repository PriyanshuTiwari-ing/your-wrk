import { sql } from "drizzle-orm";
import {
  bigint,
  char,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const inquiryStatus = pgEnum("inquiry_status", [
  "new",
  "reviewing",
  "contacted",
  "qualified",
  "won",
  "lost",
  "spam",
]);

export const budgetBand = pgEnum("budget_band", [
  "under_5k",
  "5k_15k",
  "15k_50k",
  "50k_plus",
  "undisclosed",
]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const inquiries = pgTable(
  "inquiries",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    name: text("name").notNull(),
    email: text("email").notNull(),
    company: text("company"),
    /** Optional one-line subject from the contact form. */
    subject: text("subject"),
    projectType: text("project_type").notNull(),
    budget: budgetBand("budget").notNull(),
    timeline: text("timeline"),
    message: text("message").notNull(),
    source: text("source").notNull().default("website"),
    utm: jsonb("utm").notNull().default(sql`'{}'::jsonb`),
    status: inquiryStatus("status").notNull().default("new"),
    /** HMAC of the client IP. Never the raw address. */
    ipHash: char("ip_hash", { length: 64 }),
    userAgentFamily: text("user_agent_family"),
    clientEmailStatus: text("client_email_status").notNull().default("pending"),
    founderEmailStatus: text("founder_email_status").notNull().default("pending"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("inquiries_status_created_id_idx").on(t.status, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst()),
    index("inquiries_created_at_idx").on(t.createdAt.desc().nullsFirst()),
  ],
);

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    requestSha256: char("request_sha256", { length: 64 }).notNull(),
    state: text("state").notNull(),
    responseStatus: integer("response_status"),
    responseBody: jsonb("response_body"),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.scope, t.key] }),
    check("idempotency_keys_state_check", sql`${t.state} in ('in_progress','completed')`),
    index("idempotency_keys_expires_at_idx").on(t.expiresAt),
  ],
);

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    eventType: text("event_type").notNull(),
    aggregateId: uuid("aggregate_id").notNull(),
    payload: jsonb("payload").notNull(),
    requestId: text("request_id"),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("outbox_events_status_check", sql`${t.status} in ('pending','processing','done','dead')`),
    index("outbox_events_due_idx")
      .on(t.nextAttemptAt)
      .where(sql`${t.status} in ('pending','processing')`),
  ],
);

export const webhookReceipts = pgTable(
  "webhook_receipts",
  {
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.eventId] })],
);

/** Append-only. Keep metadata free of PII (enforced in services). */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    requestId: text("request_id"),
    metadata: jsonb("metadata").notNull().default(sql`'{}'::jsonb`),
  },
  (t) => [
    check("audit_logs_actor_type_check", sql`${t.actorType} in ('admin','anonymous','system')`),
    index("audit_logs_occurred_at_idx").on(t.occurredAt.desc().nullsFirst()),
  ],
);
