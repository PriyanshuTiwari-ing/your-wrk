import "server-only";
/**
 * Request-boundary helpers for route handlers. They throw HttpError; a caller
 * (or a later helper) turns that into a response. Nothing here echoes request
 * content or validation details back to the client.
 */

const MAX_JSON_BYTES = 16 * 1024;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
    this.name = "HttpError";
  }
}

/** Anything with a Zod-style `safeParse`, so this file does not depend on zod. */
export type Schema<T> = {
  safeParse(data: unknown): { success: true; data: T } | { success: false };
};

/**
 * CSRF guard for state-changing handlers. Throws 403 unless the Origin header
 * names the same host (and port) as the Host header. A missing, `null` or
 * unparsable Origin fails closed: browsers always send Origin on cross-origin
 * and same-origin POSTs, so only non-browser callers lack it.
 */
export function assertSameOrigin(req: Request): void {
  const host = req.headers.get("host")?.trim().toLowerCase();
  const origin = req.headers.get("origin");
  if (!host || !origin) throw new HttpError(403, "forbidden_origin");

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    throw new HttpError(403, "forbidden_origin");
  }

  if (originHost !== host) throw new HttpError(403, "forbidden_origin");
}

/** Reads at most `limit` bytes. Returns null as soon as the body is known to be larger. */
async function readLimited(req: Request, limit: number): Promise<string | null> {
  const reader = req.body?.getReader();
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

export type ParseJsonOptions = {
  /** Largest body accepted, in bytes. Default 16 KB. */
  maxBytes?: number;
  /** Accepted media types, ignoring parameters such as charset. Default: application/json only. */
  contentTypes?: readonly string[];
};

/**
 * Parses and validates a JSON body.
 *  - Content-Type must be one of `options.contentTypes` (default application/json): else 415
 *  - body over `options.maxBytes` (default 16 KB), by Content-Length or by actual bytes read: 413
 *  - not valid JSON (including an empty body): 400
 *  - schema.safeParse fails: 422, with no issue details attached
 *
 * `text/plain` is the one beacons need: navigator.sendBeacon with a string sends it,
 * which avoids a CORS preflight.
 */
export async function parseJson<T>(req: Request, schema: Schema<T>, options: ParseJsonOptions = {}): Promise<T> {
  const maxBytes = options.maxBytes ?? MAX_JSON_BYTES;
  const contentTypes = options.contentTypes ?? ["application/json"];
  const mediaType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (!mediaType || !contentTypes.includes(mediaType)) throw new HttpError(415, "unsupported_media_type");

  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new HttpError(413, "payload_too_large");
  }

  const raw = await readLimited(req, maxBytes);
  if (raw === null) throw new HttpError(413, "payload_too_large");

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "invalid_json");
  }

  const result = schema.safeParse(data);
  if (!result.success) throw new HttpError(422, "invalid_body");
  return result.data;
}
