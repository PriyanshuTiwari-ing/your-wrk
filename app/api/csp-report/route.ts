/**
 * Receives CSP violation reports: the legacy `report-uri` POST
 * (application/csp-report) and the Reporting API `report-to` POST
 * (application/reports+json). Fire-and-forget: browsers ignore the response.
 */
import { requestLog } from "@/lib/log/logger";

const MAX_BYTES = 8 * 1024;
const SAMPLE_RATE = 0.2;
const ACCEPTED = new Set(["application/csp-report", "application/reports+json", "application/json"]);

const NO_STORE = { "Cache-Control": "no-store" };

/** Reads at most `limit` bytes. Returns null as soon as the body is known to be larger. */
async function readLimited(request: Request, limit: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return "";

  const decoder = new TextDecoder();
  let received = 0;
  let text = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

export async function POST(request: Request) {
  const mediaType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ACCEPTED.has(mediaType)) {
    return new Response(null, { status: 415, headers: NO_STORE });
  }

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) {
    return new Response(null, { status: 413, headers: NO_STORE });
  }

  const raw = await readLimited(request, MAX_BYTES);
  if (raw === null) {
    return new Response(null, { status: 413, headers: NO_STORE });
  }

  if (Math.random() < SAMPLE_RATE) {
    let body: unknown = raw;
    try {
      body = JSON.parse(raw);
    } catch {
      // Not JSON: log the raw text (already capped at 8 KB).
    }
    requestLog(request).warn({ kind: "csp_report", report: body }, "csp report");
  }

  return new Response(null, { status: 204, headers: NO_STORE });
}
