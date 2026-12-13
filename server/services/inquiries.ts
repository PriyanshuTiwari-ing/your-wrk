import "server-only";
import { z } from "@/shared/zod";
import { insertAudit } from "@/server/db/queries/audit";
import { insertNew } from "@/server/db/queries/inquiries";
import { enqueue } from "@/server/db/queries/outbox";
import { withTx } from "@/server/db/tx";
import { begin, canonicalSha256, complete } from "@/server/services/idempotency";
import type { InquiryInput } from "@/shared/validators/inquiry";

/**
 * Creates an inquiry, its outbox event and an audit entry in one transaction, together with the idempotency
 * key, so a retry either replays the stored result or finds nothing half-written.
 *
 * Everything that needs the network (spam checks, Turnstile, email) happens in the handler before this runs,
 * or in the outbox worker after it. Nothing inside the transaction calls out, and a lint rule enforces it.
 *
 * Runs as app_anon, which may insert but not read: the id is generated here and no INSERT uses RETURNING.
 * The outbox payload and the audit metadata hold ids and the source only, never the visitor's name, email or message.
 */

export const INQUIRY_SCOPE = "public:inquiry";
const SOURCE = "website";
const DEFAULT_PROJECT_TYPE = "General inquiry";

const StoredBody = z.strictObject({ id: z.uuid() });

export type CreateInquiryParams = {
  /** Already validated, human-checked and Turnstile-verified. */
  input: InquiryInput;
  /** Keyed hash of the client IP (hashIp). Never the raw address. */
  ipHash: string;
  userAgentFamily: string | null;
  idempotencyKey: string;
  requestId: string;
};

export type CreateInquiryResult = { id: string; replayed: boolean };

/** The part of the input that identifies the request: not the one-time token or the bot-check fields. */
function identity(input: InquiryInput) {
  return {
    name: input.name,
    email: input.email,
    company: input.company,
    subject: input.subject,
    projectType: input.projectType,
    budget: input.budget,
    timeline: input.timeline,
    message: input.message,
    utm: input.utm,
  };
}

export async function createInquiry(params: CreateInquiryParams): Promise<CreateInquiryResult> {
  const { input, ipHash, userAgentFamily, idempotencyKey, requestId } = params;
  // Hashing is CPU work with no I/O; doing it before the transaction keeps the connection held for less time.
  const requestSha256 = await canonicalSha256(identity(input));

  return withTx({ role: "app_anon", requestId }, async (tx) => {
    const claim = await begin(tx, { scope: INQUIRY_SCOPE, key: idempotencyKey, requestSha256 });
    if (claim.kind === "replay") {
      const stored = StoredBody.parse(claim.body);
      return { id: stored.id, replayed: true };
    }

    const id = crypto.randomUUID();
    await insertNew(tx, {
      id,
      name: input.name,
      email: input.email,
      company: input.company ?? null,
      subject: input.subject ?? null,
      projectType: input.projectType ?? DEFAULT_PROJECT_TYPE,
      budget: input.budget ?? "undisclosed",
      timeline: input.timeline ?? null,
      message: input.message,
      source: SOURCE,
      utm: input.utm ?? {},
      ipHash,
      userAgentFamily,
    });
    await enqueue(tx, {
      eventType: "inquiry.created",
      aggregateId: id,
      payload: { inquiryId: id },
      requestId,
    });
    await insertAudit(tx, {
      actorType: "anonymous",
      action: "inquiry.created",
      targetType: "inquiry",
      targetId: id,
      requestId,
      metadata: { source: SOURCE },
    });
    await complete(tx, { scope: INQUIRY_SCOPE, key: idempotencyKey, status: 201, body: { id } });
    return { id, replayed: false };
  });
}
