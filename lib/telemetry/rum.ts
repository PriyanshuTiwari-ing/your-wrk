import { onCLS, onFCP, onINP, onLCP, onTTFB } from "web-vitals/attribution";
import type {
  CLSMetricWithAttribution,
  FCPMetricWithAttribution,
  INPMetricWithAttribution,
  LCPMetricWithAttribution,
  TTFBMetricWithAttribution,
} from "web-vitals/attribution";

/**
 * Client-side telemetry: Core Web Vitals batched to /api/rum, page views to
 * /api/collect. No cookies, localStorage, sessionStorage or IndexedDB, and
 * nothing here identifies a person: the only identifier is web-vitals' random
 * per-page-load metric id.
 *
 * Every string is sanitised to exactly what the server accepts, because the
 * server validates strictly and one bad field would reject the whole batch.
 */

type AttributedMetric =
  | CLSMetricWithAttribution
  | FCPMetricWithAttribution
  | INPMetricWithAttribution
  | LCPMetricWithAttribution
  | TTFBMetricWithAttribution;

export type RumPayload = {
  n: "CLS" | "FCP" | "INP" | "LCP" | "TTFB";
  v: number;
  r: "good" | "needs-improvement" | "poor";
  id: string;
  nt: string;
  p: string;
  // INP
  interactionTarget?: string | undefined;
  interactionType?: "pointer" | "keyboard" | undefined;
  inputDelay?: number | undefined;
  processingDuration?: number | undefined;
  presentationDelay?: number | undefined;
  longestScriptSourceURL?: string | undefined;
  longestScriptInvoker?: string | undefined;
  totalStyleAndLayoutDuration?: number | undefined;
  // LCP
  target?: string | undefined;
  timeToFirstByte?: number | undefined;
  resourceLoadDelay?: number | undefined;
  resourceLoadDuration?: number | undefined;
  elementRenderDelay?: number | undefined;
  // CLS
  largestShiftTarget?: string | undefined;
};

const MAX_SELECTOR = 120;
const MAX_URL = 200;
const MAX_ITEMS = 10;
const MAX_BYTES = 8000; // the server accepts 8192

const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]/g;
const PATH = /^[\w\-/.~%]*$/;
const HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;

/** Strips control characters and truncates. Empty results are dropped. */
export function clean(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  return value.replace(CONTROL, "").slice(0, max) || undefined;
}

const whole = (n: number | undefined) =>
  typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.round(n)) : undefined;

/** The pathname if the server will accept it, otherwise "/other" (the server maps unknown paths there anyway). */
export function safePath(pathname: string): string {
  const path = pathname.slice(0, 200);
  return PATH.test(path) ? path : "/other";
}

/** A script URL reduced to host-less path (same origin) or host + path (other origins): no scheme, query or fragment. */
export function scriptPath(raw: string | undefined, origin: string): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw, origin);
    return clean(url.origin === origin ? url.pathname : `${url.host}${url.pathname}`, MAX_URL);
  } catch {
    return undefined;
  }
}

/** The referrer's host, or undefined when there is none, it is this site (with or without www), or it is not a plain host. */
export function referrerHostOf(referrer: string, ownHost: string): string | undefined {
  if (!referrer) return undefined;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    const own = ownHost.toLowerCase().replace(/^www\./, "");
    return host !== own && host.length <= 100 && HOST.test(host) ? host : undefined;
  } catch {
    return undefined;
  }
}

/** A web-vitals metric as the compact payload the server expects. */
export function compact(metric: AttributedMetric, pathname: string, origin: string): RumPayload {
  const base: RumPayload = {
    n: metric.name,
    v: metric.name === "CLS" ? Math.round(metric.value * 1000) / 1000 : Math.round(metric.value),
    r: metric.rating,
    id: metric.id,
    nt: metric.navigationType,
    p: safePath(pathname),
  };

  switch (metric.name) {
    case "INP": {
      const a = metric.attribution;
      const script = a.longestScript?.entry;
      return {
        ...base,
        interactionTarget: clean(a.interactionTarget, MAX_SELECTOR),
        interactionType: a.interactionType,
        inputDelay: whole(a.inputDelay),
        processingDuration: whole(a.processingDuration),
        presentationDelay: whole(a.presentationDelay),
        longestScriptSourceURL: scriptPath(script?.sourceURL, origin),
        longestScriptInvoker: clean(script?.invoker, MAX_SELECTOR),
        totalStyleAndLayoutDuration: whole(a.totalStyleAndLayoutDuration),
      };
    }
    case "LCP": {
      const a = metric.attribution;
      return {
        ...base,
        target: clean(a.target, MAX_SELECTOR),
        timeToFirstByte: whole(a.timeToFirstByte),
        resourceLoadDelay: whole(a.resourceLoadDelay),
        resourceLoadDuration: whole(a.resourceLoadDuration),
        elementRenderDelay: whole(a.elementRenderDelay),
      };
    }
    case "CLS":
      return { ...base, largestShiftTarget: clean(metric.attribution.largestShiftTarget, MAX_SELECTOR) };
    case "FCP":
    case "TTFB":
      return base;
  }
}

/** Splits a queue into batches the server accepts: at most 10 metrics and about 8 KB each. */
export function chunks(items: RumPayload[], maxItems = MAX_ITEMS, maxBytes = MAX_BYTES): RumPayload[][] {
  const encoder = new TextEncoder();
  const out: RumPayload[][] = [];
  let current: RumPayload[] = [];
  for (const item of items) {
    const next = [...current, item];
    if (current.length > 0 && (next.length > maxItems || encoder.encode(JSON.stringify(next)).length > maxBytes)) {
      out.push(current);
      current = [item];
    } else {
      current = next;
    }
  }
  if (current.length > 0) out.push(current);
  return out;
}

/** Global Privacy Control: when the browser says "do not sell or share", nothing is sent. */
function optedOut(): boolean {
  return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

/**
 * sendBeacon survives the page closing. A string body goes as text/plain, which
 * /api/rum accepts; /api/collect wants application/json, so that one is a typed
 * Blob. If the beacon is refused, fall back to a keepalive fetch.
 */
function send(url: string, json: string, type: "text/plain" | "application/json"): void {
  try {
    const body = type === "text/plain" ? json : new Blob([json], { type });
    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(url, body)) return;
  } catch {
    // fall through to fetch
  }
  void fetch(url, {
    method: "POST",
    body: json,
    keepalive: true,
    credentials: "omit",
    headers: { "content-type": type },
  }).catch(() => {});
}

const queue: RumPayload[] = [];
let started = false;

function flush(): void {
  if (queue.length === 0) return;
  for (const batch of chunks(queue.splice(0))) send("/api/rum", JSON.stringify(batch), "text/plain");
}

/** Starts collecting Core Web Vitals. Safe to call more than once. */
export function startRum(): void {
  if (started || optedOut()) return;
  started = true;

  const report = (metric: AttributedMetric) => {
    queue.push(compact(metric, location.pathname, location.origin));
  };
  onFCP(report);
  onLCP(report);
  onCLS(report);
  onINP(report);
  onTTFB(report);

  // Registered after web-vitals' own listeners, so the final values are queued before this runs.
  addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
  addEventListener("pagehide", flush);
}

let firstPageview = true;

/** Counts one page view. The referrer is only meaningful for the first one; later ones are in-site navigations. */
export function trackPageview(): void {
  if (optedOut()) return;
  const body: { p: string; r?: string } = { p: safePath(location.pathname) };
  if (firstPageview) {
    const host = referrerHostOf(document.referrer, location.hostname);
    if (host) body.r = host;
  }
  firstPageview = false;
  send("/api/collect", JSON.stringify(body), "application/json");
}
