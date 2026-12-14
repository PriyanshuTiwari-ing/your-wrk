import { contactSchema, MIN_FILL_MS } from "@/lib/contact/schema";
import { sendContactEmail } from "@/lib/contact/send";
import { HttpError, assertSameOrigin, parseJson } from "@/lib/security/request";
import { logger } from "@/server/log/logger";

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: NO_STORE });

let warned = false;

/**
 * Contact form. Rate limiting happens in proxy.ts (the `contact` limiter), so a
 * request that reaches this handler has already been counted. Errors are coarse
 * codes only: nothing about the schema, the provider or the environment leaks.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    // 5000 characters can be 20 KB in UTF-8, plus the other fields and JSON escapes.
    const input = await parseJson(request, contactSchema, { maxBytes: 32 * 1024 });

    // Too fast to be a person (also rejects a startedAt in the future).
    if (Date.now() - input.startedAt < MIN_FILL_MS) throw new HttpError(422, "invalid_body");

    const result = await sendContactEmail(input);
    if (result === "not_configured") return fail(503, "unavailable");
    if (result === "failed") return fail(502, "send_failed");
    return new Response(null, { status: 204, headers: NO_STORE });
  } catch (error) {
    if (error instanceof HttpError) return fail(error.status, error.code);
    if (!warned) {
      warned = true;
      logger.warn("contact: unexpected error");
    }
    return fail(500, "internal");
  }
}
