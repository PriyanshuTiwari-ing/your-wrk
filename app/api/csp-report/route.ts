import { apiNoContent, unsupportedMethods } from "@/lib/api/respond";
import { jsonError } from "@/lib/errors";
import { requestLog } from "@/lib/log/logger";
import { parseJson } from "@/lib/security/request";

/**
 * Receives CSP violation reports: the legacy `report-uri` POST
 * (application/csp-report) and the Reporting API `report-to` POST
 * (application/reports+json). Fire-and-forget: browsers ignore the response.
 *
 * Browsers always send JSON here, so anything that is not (wrong type, over
 * 8 KB, not JSON) is refused and never logged; only a well-formed report is
 * sampled into the log.
 */
const MAX_BYTES = 8 * 1024;
const SAMPLE_RATE = 0.2;
const ACCEPTED = ["application/csp-report", "application/reports+json", "application/json"];

/** Any JSON value: the report is only logged, never interpreted. */
const anyJson = { safeParse: (data: unknown) => ({ success: true as const, data }) };

export async function POST(request: Request) {
  try {
    const report = await parseJson(request, anyJson, { maxBytes: MAX_BYTES, contentTypes: ACCEPTED });
    if (Math.random() < SAMPLE_RATE) {
      requestLog(request).warn({ kind: "csp_report", report }, "csp report");
    }
    return apiNoContent();
  } catch (error) {
    return jsonError(error);
  }
}

export const { GET, PUT, PATCH, DELETE, HEAD, OPTIONS } = unsupportedMethods(["POST"]);
