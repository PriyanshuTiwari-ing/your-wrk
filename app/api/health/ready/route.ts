import { getEnv } from "@/env";
import { readiness } from "@/server/health";
import { bearerMatches } from "@/server/security/cron-auth";

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

/**
 * Readiness: 200 when the database, Redis and the outbox are all healthy, 503 otherwise.
 *
 * Anyone may ask, and learns only `{ status }`. A caller with `Authorization: Bearer <CRON_SECRET>` also gets which
 * check failed and the outbox lag in seconds. Never a hostname, a version or an error message.
 * Reading the request's headers first is what keeps this handler at request time (it is never prerendered).
 */
export async function GET(request: Request): Promise<Response> {
  // First, before any I/O: reading the request is what moves this handler to request time, so the build's
  // prerender attempt stops here instead of running the checks.
  const authorization = request.headers.get("authorization");
  const result = await readiness();
  const status = result.status === "ok" ? 200 : 503;

  const detailed = bearerMatches(authorization, getEnv().CRON_SECRET);
  const body = detailed
    ? { status: result.status, db: result.db, redis: result.redis, outboxLagSeconds: result.outboxLagSeconds }
    : { status: result.status };
  return Response.json(body, { status, headers: NO_STORE });
}
