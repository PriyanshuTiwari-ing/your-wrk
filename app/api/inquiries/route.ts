import { z } from "zod";
import { AppError, jsonError } from "@/lib/errors";
import { requestLog } from "@/lib/log/logger";
import { reportRequestError } from "@/lib/log/report";
import { assertSameOrigin } from "@/lib/security/origin";
import { applyClientLimit, applyLimit } from "@/lib/security/rate-limit";
import { parseJson } from "@/lib/security/request";

/**
 * Inquiry intake. Only the abuse gate and body validation exist so far; the
 * handler never accepts a valid inquiry yet (501) because Turnstile, storage
 * and email arrive in later steps. Order matters: the origin check, then rate limits, so a
 * flood is stopped before any Turnstile call or body work.
 */
const inquirySchema = z.strictObject({
  name: z.string().min(1).max(120),
  email: z.email().max(254),
  message: z.string().min(1).max(5_000),
});

export async function POST(request: Request) {
  try {
    // Cheapest check first: a foreign origin is refused before it costs a Redis call.
    assertSameOrigin(request);
    // Per hashed IP first, so one noisy client's rejected requests do not eat the global budget.
    await applyClientLimit("intake", request);
    await applyLimit("intake-global", "all");

    // TODO(next step): verify Turnstile here, before anything else touches the body.
    try {
      await parseJson(request, inquirySchema);
    } catch {
      throw new AppError("VALIDATION");
    }
    return Response.json({ error: "not_implemented" }, { status: 501, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // Codes only: never the body, the address or the error message.
    if (error instanceof AppError) {
      requestLog(request).info({ route: "inquiries", code: error.code }, "inquiry rejected");
      return jsonError(error);
    }
    await reportRequestError(error, request);
    return jsonError(new AppError("INTERNAL"));
  }
}
