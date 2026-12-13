import { z } from "zod";
import { PUBLIC_JSON_MAX_BYTES, apiJson, unsupportedMethods } from "@/lib/api/respond";
import { AppError, jsonError } from "@/lib/errors";
import { requestLog } from "@/lib/log/logger";
import { reportRequestError } from "@/lib/log/report";
import { assertSameOrigin } from "@/lib/security/origin";
import { applyClientLimit, applyLimit } from "@/lib/security/rate-limit";
import { HttpError, parseJson } from "@/lib/security/request";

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
      await parseJson(request, inquirySchema, { maxBytes: PUBLIC_JSON_MAX_BYTES });
    } catch (error) {
      // 415 and 413 keep their own status; a body that is not valid JSON or not an inquiry is a plain 400.
      if (error instanceof HttpError && (error.status === 415 || error.status === 413)) throw error;
      if (error instanceof HttpError) throw new AppError("VALIDATION");
      throw error;
    }
    return apiJson({ error: "not_implemented" }, 501);
  } catch (error) {
    // Codes only: never the body, the address or the error message.
    // Expected refusals: a code in the log, never the body, address or message.
    if (error instanceof AppError || error instanceof HttpError) {
      requestLog(request).info({ route: "inquiries", code: error.code }, "inquiry rejected");
      return jsonError(error);
    }
    await reportRequestError(error, request);
    return jsonError(new AppError("INTERNAL"));
  }
}

export const { GET, PUT, PATCH, DELETE, HEAD, OPTIONS } = unsupportedMethods(["POST"]);
