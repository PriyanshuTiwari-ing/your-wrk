import { z } from "zod";
import { env } from "@/env";
import { PUBLIC_JSON_MAX_BYTES, apiNoContent, unsupportedMethods } from "@/lib/api/respond";
import { AppError, jsonError } from "@/lib/errors";
import { requestLog } from "@/lib/log/logger";
import { reportRequestError } from "@/lib/log/report";
import { getRedis } from "@/lib/redis";
import { clientIp } from "@/lib/security/client-key";
import { HttpError, assertSameOrigin, parseJson } from "@/lib/security/request";
import { BOT_UA, COUNTER_TTL_SECONDS, keys, normalizePath, referrerHost, visitorHash } from "@/lib/telemetry/collect";
import { dailySalt, utcDay } from "@/lib/telemetry/salt";
import { ServerTiming } from "@/lib/telemetry/server-timing";

/**
 * Cookieless, IP-free page-view counter. Stores only aggregate counts: page
 * views per path, unique visitors per path (HyperLogLog) and referrer hosts.
 * Never stored: IP, user agent, the visitor hash (outside the HyperLogLog), a
 * query string, or a full referrer.
 */
const bodySchema = z.strictObject({
  p: z.string().max(200).regex(/^[\w\-/.~%]*$/),
  r: z
    .string()
    .max(100)
    .regex(/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i)
    .optional(),
});

const noContent = (timing?: ServerTiming) => respond(apiNoContent(), timing);

function respond(response: Response, timing?: ServerTiming): Response {
  timing?.applyTo(response.headers);
  return response;
}

let warned = false;
/** One warning per process, carrying the first affected request's id. */
function warnOnce(request: Request, message: string) {
  if (warned) return;
  warned = true;
  requestLog(request).warn({ component: "collect" }, message);
}

export async function POST(request: Request) {
  const ua = request.headers.get("user-agent") ?? "";
  if (env.ANALYTICS_ENABLED !== "1" || request.headers.get("sec-gpc") === "1" || BOT_UA.test(ua)) {
    return noContent();
  }

  const timing = new ServerTiming(); // only the work below; the early 204s above do none
  try {
    assertSameOrigin(request);
    const body = await timing.measure("parse", () => parseJson(request, bodySchema, { maxBytes: PUBLIC_JSON_MAX_BYTES }));

    const siteHost = env.SITE_HOST;
    const redis = getRedis();
    const day = utcDay();
    const salt = redis && siteHost ? await timing.measure("salt", () => dailySalt(day)) : null;
    if (!redis || !siteHost || !salt) return noContent(timing); // fail closed: record nothing

    const path = normalizePath(body.p);
    const referrer = referrerHost(body.r, siteHost);
    const visitor = await timing.measure("hash", () => visitorHash(salt, siteHost, clientIp(request.headers), ua));

    const pageViews = keys.pageViews(day);
    const uniques = keys.uniques(day, path);
    const pipeline = redis.pipeline().hincrby(pageViews, path, 1).pfadd(uniques, visitor);
    pipeline.expire(pageViews, COUNTER_TTL_SECONDS).expire(uniques, COUNTER_TTL_SECONDS);
    if (referrer) {
      const referrers = keys.referrers(day);
      pipeline.hincrby(referrers, referrer, 1).expire(referrers, COUNTER_TTL_SECONDS);
    }

    try {
      await timing.measure("redis", () => pipeline.exec());
    } catch {
      warnOnce(request, "Redis write failed; nothing recorded");
    }
    return noContent(timing);
  } catch (error) {
    if (error instanceof HttpError) {
      return respond(jsonError(error), timing);
    }
    await reportRequestError(error, request);
    return respond(jsonError(new AppError("INTERNAL")), timing);
  }
}

export const { GET, PUT, PATCH, DELETE, HEAD, OPTIONS } = unsupportedMethods(["POST"]);
