import "server-only";
import { projects } from "@/data/portfolio";

/** 400 days. Every counter key expires this long after its last write. */
export const COUNTER_TTL_SECONDS = 400 * 24 * 60 * 60;

/** Bots, crawlers and automation never reach the counters. */
export const BOT_UA = /bot|crawl|spider|headless|lighthouse/i;

const KNOWN_PATHS = new Set<string>(["/", ...projects.map((project) => `/work/${project.slug}`)]);

/**
 * Maps whatever the client sent to one of the site's real pages, or "/other".
 * The path is client-controlled; allowing only known routes keeps the key space
 * and the hash fields bounded and means no identifier can end up in storage.
 */
export function normalizePath(raw: string): string {
  let path = raw;
  try {
    path = decodeURIComponent(raw);
  } catch {
    return "/other";
  }
  path = path.toLowerCase();
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return KNOWN_PATHS.has(path) ? path : "/other";
}

/** The referrer's host, lower-case, without "www.", or null when it is the site itself. */
export function referrerHost(raw: string | undefined, siteHost: string): string | null {
  if (!raw) return null;
  const host = raw.toLowerCase().replace(/^www\./, "");
  const own = siteHost.toLowerCase().replace(/^www\./, "");
  return host === own ? null : host;
}

/**
 * base64url(SHA-256(salt|siteHost|ip|ua)).slice(0, 16). Only ever passed to
 * PFADD: a HyperLogLog keeps no elements, so the value is not stored anywhere.
 * The salt rotates daily, so a visitor cannot be followed across days.
 */
export async function visitorHash(salt: string, siteHost: string, ip: string, ua: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}|${siteHost}|${ip}|${ua}`));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "").slice(0, 16);
}

export const keys = {
  /** Hash: path -> page views for the day. */
  pageViews: (day: string) => `pv:${day}`,
  /** HyperLogLog of visitor hashes for one path and day. Union with PFCOUNT for site-wide uniques. */
  uniques: (day: string, path: string) => `uv:${day}:${path}`,
  /** Hash: external referrer host -> visits for the day. */
  referrers: (day: string) => `ref:${day}`,
} as const;
