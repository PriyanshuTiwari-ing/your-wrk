import "server-only";
import { Webhook } from "svix";
import { z } from "zod";
import { AppError, jsonError } from "@/lib/errors";
import { requestLog } from "@/lib/log/logger";
import { reportRequestError } from "@/lib/log/report";
import { applyLimit } from "@/lib/security/rate-limit";
import type { EmailDeliveryStatus, ResendEvent, ResendEventStore } from "@/lib/webhooks/resend-store";

/**
 * Resend delivery webhooks, signed with Svix. Order, and why:
 *   1. the signing secret must be configured (else 503: we cannot tell real from forged)
 *   2. the three svix-* headers must be present, and the body small (cheap refusals)
 *   3. verify the signature over the RAW body; the library also enforces the timestamp tolerance
 *   4. only then rate limit ("webhook", per provider): a flood of forged requests must not
 *      be able to use up the budget real deliveries need
 *   5. parse, map, and record once through the store
 * Every refusal for authenticity is a bare 401 with no detail.
 */

/** Resend's payloads are a few KB; anything near this is not one. */
const MAX_BYTES = 64 * 1024;

const NO_STORE = { "Cache-Control": "no-store" } as const;
const unauthorized = () => Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
const ok = (extra: Record<string, unknown> = {}) =>
  Response.json({ received: true, ...extra }, { status: 200, headers: NO_STORE });

/** Tag names the sender sets on every inquiry email. */
export const TAG_INQUIRY = "inquiry_id";
export const TAG_KIND = "kind";

const STATUS_BY_TYPE: Readonly<Record<string, EmailDeliveryStatus>> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "complained",
};

/** Resend tag values are ASCII letters, digits, underscores and dashes. */
const tagValue = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);

const tagsSchema = z.union([
  z.record(z.string(), z.string()), // { inquiry_id: "...", kind: "..." }
  z.array(z.object({ name: z.string(), value: z.string() })), // [{ name, value }]
]);

const eventSchema = z.looseObject({
  type: z.string().min(1).max(100),
  data: z.looseObject({
    email_id: z.string().min(1).max(200),
    tags: tagsSchema.optional(),
  }),
});

function readTag(tags: z.infer<typeof tagsSchema> | undefined, name: string): string | null {
  if (!tags) return null;
  const raw = Array.isArray(tags) ? tags.find((tag) => tag.name === name)?.value : tags[name];
  const parsed = tagValue.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** The event to record, or null for a type the site does not act on. Pure. */
export function mapResendEvent(eventId: string, payload: unknown): ResendEvent | null | "invalid" {
  const parsed = eventSchema.safeParse(payload);
  if (!parsed.success) return "invalid";
  const status = STATUS_BY_TYPE[parsed.data.type];
  if (!status) return null;
  return {
    eventId,
    type: parsed.data.type,
    emailId: parsed.data.data.email_id,
    status,
    inquiryId: readTag(parsed.data.data.tags, TAG_INQUIRY),
    kind: readTag(parsed.data.data.tags, TAG_KIND),
  };
}

export type ResendWebhookDeps = {
  secret: () => string | undefined;
  store: () => ResendEventStore | null;
  /** Defaults to the shared limiter; a test seam. */
  limit?: (provider: string) => Promise<unknown>;
};

export function createResendWebhookHandler(deps: ResendWebhookDeps) {
  const limit = deps.limit ?? ((provider: string) => applyLimit("webhook", provider));
  let cached: { secret: string; webhook: Webhook } | undefined;
  const webhookFor = (secret: string) => {
    if (cached?.secret !== secret) cached = { secret, webhook: new Webhook(secret) };
    return cached.webhook;
  };

  return async function POST(request: Request): Promise<Response> {
    const log = requestLog(request);
    try {
      const secret = deps.secret();
      if (!secret) {
        log.error({ component: "webhook", provider: "resend" }, "RESEND_WEBHOOK_SECRET is not set; cannot verify");
        throw new AppError("UNAVAILABLE", { retryAfter: 30 });
      }

      const id = request.headers.get("svix-id");
      const timestamp = request.headers.get("svix-timestamp");
      const signature = request.headers.get("svix-signature");
      if (!id || !timestamp || !signature) return unauthorized();

      const declared = Number(request.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > MAX_BYTES) {
        return Response.json({ error: "payload_too_large" }, { status: 413, headers: NO_STORE });
      }
      const raw = await request.text();
      if (raw.length > MAX_BYTES) {
        return Response.json({ error: "payload_too_large" }, { status: 413, headers: NO_STORE });
      }

      try {
        // svix 2.x returns nothing from verify(); it throws on a bad signature or a stale timestamp.
        webhookFor(secret).verify(raw, { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": signature });
      } catch {
        log.warn({ event: "webhook_rejected", provider: "resend" }, "webhook signature rejected");
        return unauthorized();
      }

      await limit("resend");

      // The signature covers exactly these bytes, so parsing them now is parsing what was signed.
      let payload: unknown;
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = undefined;
      }
      const event = mapResendEvent(id, payload);
      if (event === "invalid") {
        // Authentic but not the shape we know: acknowledge, or Resend retries something that cannot succeed.
        log.warn({ event: "webhook_unparseable", provider: "resend", eventId: id }, "webhook payload not recognised");
        return ok({ ignored: true });
      }
      if (event === null) return ok({ ignored: true });

      const store = deps.store();
      if (!store) {
        log.error({ component: "webhook", provider: "resend" }, "no event store configured; asking Resend to retry");
        throw new AppError("UNAVAILABLE", { retryAfter: 30 });
      }

      const result = await store.recordOnce(event);
      log.info(
        { event: "webhook", provider: "resend", type: event.type, eventId: id, result, hasInquiry: event.inquiryId !== null },
        "webhook processed",
      );
      return ok();
    } catch (error) {
      if (error instanceof AppError) return jsonError(error);
      // The store failed: nothing was committed, so a 500 makes Resend retry and the event is processed then.
      await reportRequestError(error, request);
      return jsonError(new AppError("INTERNAL"));
    }
  };
}
