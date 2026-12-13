import { createHash, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/env";
import { processOutboxOnce } from "@/server/jobs/outbox";

/** Sending can take a few seconds per event; a run handles up to 25. */
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

/** Compares through a fixed-length digest, so neither the length nor the content of the secret leaks by timing. */
function bearerMatches(header: string | null, secret: string): boolean {
  const supplied = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  const a = createHash("sha256").update(supplied).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

/**
 * Safety net for the outbox: Vercel Cron calls this with `Authorization: Bearer <CRON_SECRET>`. It retries events
 * the request-time `after()` run could not finish, and reclaims events a crashed run abandoned. Counts only.
 */
export async function GET(request: Request): Promise<Response> {
  if (!bearerMatches(request.headers.get("authorization"), getEnv().CRON_SECRET)) {
    return Response.json({ code: "UNAUTHORIZED", message: "Sign in to continue." }, { status: 401, headers: NO_STORE });
  }
  const counts = await processOutboxOnce({ limit: 25 });
  return Response.json(counts, { headers: NO_STORE });
}
