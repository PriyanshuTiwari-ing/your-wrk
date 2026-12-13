import "server-only";
import { getEnv } from "@/env";
import { AppError } from "@/server/errors";
import { z } from "@/shared/zod";

/**
 * Server-side verification of a Cloudflare Turnstile token. Intake fails closed: a token that does not
 * verify is SPAM, and an unreachable or slow Cloudflare is UPSTREAM (the visitor can retry), never a pass.
 *
 * The token and the secret are never logged, and never placed in an error. Only Cloudflare's error codes are.
 */

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 3500;
const MAX_TOKEN_LENGTH = 2048;
/** Cloudflare's documented dummy secrets (1x… always passes, 2x… always fails, 3x… token already spent). */
const TEST_SECRET = /^[123]x0+AA$/;

const SiteverifyResponse = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  action: z.string().optional(),
  "error-codes": z.array(z.string()).optional(),
});

export type VerifyTurnstileInput = {
  token: string;
  /** The visitor's IP, from a trusted source. Sent as `remoteip` when known. */
  ip?: string | undefined;
  /** The action the widget was rendered with, for example "inquiry". */
  expectedAction: string;
  /** Lets a retry of the same request re-verify the same token (Cloudflare's `idempotency_key`). */
  idempotencyKey?: string | undefined;
};

function spam(codes: readonly string[] = []): AppError {
  return new AppError("SPAM", { cause: new Error(`turnstile rejected: ${codes.join(",") || "no-code"}`) });
}

function upstream(reason: string): AppError {
  return new AppError("UPSTREAM", { cause: new Error(`turnstile unavailable: ${reason}`) });
}

/** Resolves when the token is valid for this site and action. Throws AppError SPAM or UPSTREAM otherwise. */
export async function verifyTurnstile(input: VerifyTurnstileInput): Promise<void> {
  const { token, ip, expectedAction, idempotencyKey } = input;
  if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) throw spam(["invalid-token-length"]);

  const env = getEnv();
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  if (ip) body.set("remoteip", ip);
  if (idempotencyKey) body.set("idempotency_key", idempotencyKey);

  let response: Response;
  try {
    response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    // Name only: a fetch error's message can carry the request URL or details of the connection.
    throw upstream(error instanceof Error ? error.name : "network");
  }
  if (!response.ok) throw upstream(`http ${response.status}`);

  let parsed: z.infer<typeof SiteverifyResponse>;
  try {
    parsed = SiteverifyResponse.parse(await response.json());
  } catch {
    throw upstream("malformed response");
  }

  const codes = parsed["error-codes"] ?? [];
  if (!parsed.success) {
    // Cloudflare's own fault is retryable; everything else is a bad or reused token.
    if (codes.includes("internal-error")) throw upstream("internal-error");
    throw spam(codes);
  }

  const relaxed =
    env.NODE_ENV !== "production" && (parsed.hostname === "localhost" || TEST_SECRET.test(env.TURNSTILE_SECRET_KEY));
  if (!relaxed && parsed.hostname !== new URL(env.APP_URL).hostname) throw spam(["hostname-mismatch"]);
  if (parsed.action !== undefined && parsed.action !== "" && parsed.action !== expectedAction) {
    throw spam(["action-mismatch"]);
  }
}
