import { connection } from "next/server";

/**
 * Liveness: the process is up and can answer. No I/O of any kind, so a database or Redis outage never makes a
 * monitor restart a healthy server. `connection()` keeps the handler out of build-time prerendering, so the answer
 * is always a live one. Readiness is /api/health/ready.
 */
export async function GET(): Promise<Response> {
  await connection();
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
