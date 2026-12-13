import { after } from "next/server";
import { AppError, toPublicError } from "@/server/errors";
import { jsonError } from "@/server/result";
import { assertHuman } from "@/server/security/anti-spam";
import { getClientIp, hashIp } from "@/server/security/client-ip";
import { HttpError, parseJson } from "@/server/security/request";
import { verifyTurnstile } from "@/server/security/turnstile";
import { userAgentFamily } from "@/server/security/user-agent";
import { processOutboxOnce } from "@/server/jobs/outbox";
import { createInquiry } from "@/server/services/inquiries";
import { IdempotencyKey } from "@/server/validators/common";
import { InquiryInput } from "@/shared/validators/inquiry";
import { logger } from "@/server/log/logger";

const MAX_BODY_BYTES = 16 * 1024;
const REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_IP = "0.0.0.0";

/** A body already checked for type and size; the schema is applied after, to report field errors. */
const anyJson = { safeParse: (data: unknown) => ({ success: true as const, data }) };

let warned = false;

/**
 * Public inquiry intake. Checks run cheapest first, and nothing touches the database or Cloudflare until the
 * request is well formed and looks human:
 *   idempotency key -> content type and size -> schema -> honeypot and timing -> Turnstile -> one transaction.
 * Rate limiting is in proxy.ts. No email is sent here: the transaction queues an outbox event, and the outbox
 * worker sends the emails. Errors are the public shape from toPublicError, never SQL, hosts or stack traces.
 */
export async function POST(request: Request): Promise<Response> {
  const supplied = request.headers.get("x-request-id");
  const requestId = supplied && REQUEST_ID.test(supplied) ? supplied : crypto.randomUUID();
  const init = (extra?: Record<string, string>): ResponseInit => ({
    headers: { "x-request-id": requestId, ...extra },
  });

  try {
    const key = IdempotencyKey.safeParse(request.headers.get("idempotency-key") ?? "");
    if (!key.success) {
      throw new AppError("VALIDATION", {
        publicMessage: "An Idempotency-Key header is required.",
        details: { "idempotency-key": "Send 16 to 64 letters, digits, - or _." },
      });
    }

    const body = await parseJson(request, anyJson, { maxBytes: MAX_BODY_BYTES });
    // A filled honeypot is answered as spam, without field details: the schema would name the field.
    if (typeof body === "object" && body !== null && "website" in body && body.website !== "" && body.website !== undefined) {
      throw new AppError("SPAM");
    }
    const parsed = InquiryInput.safeParse(body);
    if (!parsed.success) {
      const details: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path.length > 0 ? issue.path.join(".") : "body";
        details[field] ??= issue.code === "unrecognized_keys" ? "Not allowed." : issue.message;
      }
      throw new AppError("VALIDATION", { details });
    }
    const input = parsed.data;

    assertHuman({ website: input.website, startedAt: input.startedAt });

    const ip = getClientIp(request.headers);
    await verifyTurnstile({
      token: input.turnstileToken,
      ip: ip === NO_IP ? undefined : ip,
      expectedAction: "inquiry",
      // Cloudflare accepts a UUID here: a retry of the same request then re-verifies the same token.
      idempotencyKey: UUID.test(key.data) ? key.data : undefined,
    });

    const result = await createInquiry({
      input,
      ipHash: await hashIp(ip),
      userAgentFamily: userAgentFamily(request.headers.get("user-agent")),
      idempotencyKey: key.data,
      requestId,
    });

    // Send the emails right after the response, so they go out within seconds. The cron run is only a safety net.
    if (!result.replayed) after(() => processOutboxOnce({ limit: 5 }));

    return Response.json(
      { id: result.id },
      {
        status: 201,
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "x-request-id": requestId,
          ...(result.replayed ? { "Idempotency-Replayed": "true" } : {}),
        },
      },
    );
  } catch (error) {
    if (error instanceof HttpError) {
      // 400 invalid JSON, 413 too large, 415 wrong type: the public shape, with the status the guard chose.
      const publicError = toPublicError(
        new AppError("VALIDATION", { publicMessage: "That request could not be read." }),
      );
      return Response.json(publicError, {
        status: error.status,
        headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "x-request-id": requestId },
      });
    }
    if (!(error instanceof AppError) && !warned) {
      warned = true;
      logger.warn({ errorName: error instanceof Error ? error.name : "error" }, "inquiries: unexpected error");
    }
    return jsonError(error, init(error instanceof AppError && error.retryAfter ? { "Retry-After": error.retryAfter } : undefined));
  }
}
