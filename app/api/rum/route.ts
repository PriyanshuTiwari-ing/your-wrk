import { z } from "zod";
import { env } from "@/env";
import { HttpError, assertSameOrigin, parseJson } from "@/lib/security/request";
import { BOT_UA, normalizePath } from "@/lib/telemetry/collect";

/**
 * Real-user performance metrics (Core Web Vitals) as one log line each. Nothing
 * is stored and nothing identifying is logged: no IP, no user agent, and the
 * path is mapped to one of the site's own pages.
 */
const NUMBER_LIMIT = 10_000_000; // generous for milliseconds, far below anything meaningful

// Enums are fixed literals well under 200 characters; the 200 cap applies to the free strings (id, path).
const metricSchema = z.strictObject({
  name: z.enum(["CLS", "FCP", "INP", "LCP", "TTFB"]),
  value: z.number().finite().min(0).max(NUMBER_LIMIT),
  delta: z.number().finite().min(-NUMBER_LIMIT).max(NUMBER_LIMIT),
  rating: z.enum(["good", "needs-improvement", "poor"]),
  /** Random per page load (web-vitals' metric id); opaque and never persisted client-side. */
  id: z.string().max(200).regex(/^[\w-]+$/),
  navigationType: z.enum(["navigate", "reload", "back-forward", "back-forward-cache", "prerender", "restore"]),
  path: z.string().max(200).regex(/^[\w\-/.~%]*$/),
});

const bodySchema = z.array(metricSchema).max(10);

const NO_STORE = { "Cache-Control": "no-store" };
const noContent = () => new Response(null, { status: 204, headers: NO_STORE });

let warned = false;

export async function POST(request: Request) {
  const ua = request.headers.get("user-agent") ?? "";
  if (env.ANALYTICS_ENABLED !== "1" || request.headers.get("sec-gpc") === "1" || BOT_UA.test(ua)) {
    return noContent();
  }

  try {
    assertSameOrigin(request);
    const metrics = await parseJson(request, bodySchema, {
      maxBytes: 8 * 1024,
      contentTypes: ["application/json", "text/plain"],
    });

    for (const metric of metrics) {
      console.log(JSON.stringify({ kind: "rum", ...metric, path: normalizePath(metric.path) }));
    }
    return noContent();
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ error: error.code }, { status: error.status, headers: NO_STORE });
    }
    if (!warned) {
      warned = true;
      console.warn("rum: unexpected error");
    }
    return Response.json({ error: "internal" }, { status: 500, headers: NO_STORE });
  }
}
