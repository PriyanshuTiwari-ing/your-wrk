import { z } from "zod";
import { env } from "@/env";
import { requestLog } from "@/lib/log/logger";
import { HttpError, assertSameOrigin, parseJson } from "@/lib/security/request";
import { BOT_UA, normalizePath } from "@/lib/telemetry/collect";

/**
 * Real-user performance metrics (Core Web Vitals) as one log line each. Nothing
 * is stored and nothing identifying is logged: no IP, no user agent, and the
 * path is mapped to one of the site's own pages.
 *
 * The payload is the compact shape rum.ts sends: n (metric name), v (value:
 * CLS to 3 decimals, the others whole milliseconds), r (rating), id, nt
 * (navigation type), p (pathname), plus attribution fields that only the
 * matching metric may carry.
 */
const NUMBER_LIMIT = 10_000_000; // generous for milliseconds, far below anything meaningful

const ms = z.number().min(0).max(NUMBER_LIMIT);
/** Selectors and invokers: any text up to 200 characters, but no control or line-separator characters. */
const text = z.string().max(200).regex(/^[^\u0000-\u001f\u007f\u2028\u2029]*$/);
/** Script URLs carry no query string, fragment or whitespace. */
const url = z.string().max(200).regex(/^[^?#\s\u0000-\u001f\u007f]*$/);

// Enums are fixed literals well under 200 characters; the 200 cap applies to the free strings.
const common = {
  v: ms,
  r: z.enum(["good", "needs-improvement", "poor"]),
  /** Random per page load (web-vitals' metric id); opaque and never persisted client-side. */
  id: z.string().max(200).regex(/^[\w-]+$/),
  nt: z.enum(["navigate", "reload", "back-forward", "back-forward-cache", "prerender", "restore"]),
  p: z.string().max(200).regex(/^[\w\-/.~%]*$/),
};

const metricSchema = z.discriminatedUnion("n", [
  z.strictObject({ n: z.literal("FCP"), ...common }),
  z.strictObject({ n: z.literal("TTFB"), ...common }),
  z.strictObject({ n: z.literal("CLS"), ...common, largestShiftTarget: text.optional() }),
  z.strictObject({
    n: z.literal("LCP"),
    ...common,
    target: text.optional(),
    timeToFirstByte: ms.optional(),
    resourceLoadDelay: ms.optional(),
    resourceLoadDuration: ms.optional(),
    elementRenderDelay: ms.optional(),
  }),
  z.strictObject({
    n: z.literal("INP"),
    ...common,
    interactionTarget: text.optional(),
    interactionType: z.enum(["pointer", "keyboard"]).optional(),
    inputDelay: ms.optional(),
    processingDuration: ms.optional(),
    presentationDelay: ms.optional(),
    longestScriptSourceURL: url.optional(),
    longestScriptInvoker: text.optional(),
    totalStyleAndLayoutDuration: ms.optional(),
  }),
]);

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
    const log = requestLog(request);
    const metrics = await parseJson(request, bodySchema, {
      maxBytes: 8 * 1024,
      contentTypes: ["application/json", "text/plain"],
    });

    for (const metric of metrics) {
      log.info({ kind: "rum", ...metric, p: normalizePath(metric.p) }, "rum");
    }
    return noContent();
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ error: error.code }, { status: error.status, headers: NO_STORE });
    }
    if (!warned) {
      warned = true;
      requestLog(request).warn({ component: "rum" }, "unexpected error");
    }
    return Response.json({ error: "internal" }, { status: 500, headers: NO_STORE });
  }
}
