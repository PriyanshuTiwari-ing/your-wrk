import "server-only";
import { fileTypeFromBuffer } from "file-type";
import { imageSize } from "image-size";

/**
 * Decides whether uploaded bytes are the image they were declared to be. Pure: it takes the bytes and the
 * declaration and returns a verdict, so it is tested with real files. Nothing the browser sent is believed:
 * the type comes from the file's magic bytes, the size from the bytes, the hash from the bytes.
 */

export const ALLOWED_IMAGE_TYPES = ["image/avif", "image/webp", "image/png", "image/jpeg"] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

export const EXTENSIONS: Record<AllowedImageType, string> = {
  "image/avif": "avif",
  "image/webp": "webp",
  "image/png": "png",
  "image/jpeg": "jpg",
};

/** How much of the file the type check reads: file-type needs at most a few KB. */
const SNIFF_BYTES = 4100;

export type Verdict =
  | { ok: true; sha256Hex: string; width: number; height: number }
  | { ok: false; reason: "size_mismatch" | "type_mismatch" | "hash_mismatch" | "unreadable_image" };

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyImage(
  bytes: Uint8Array,
  declared: { mimeType: string; byteSize: number; sha256Hex: string | null },
): Promise<Verdict> {
  if (bytes.byteLength !== declared.byteSize) return { ok: false, reason: "size_mismatch" };

  const detected = await fileTypeFromBuffer(bytes.subarray(0, SNIFF_BYTES));
  if (!detected || detected.mime !== declared.mimeType || !(ALLOWED_IMAGE_TYPES as readonly string[]).includes(detected.mime)) {
    return { ok: false, reason: "type_mismatch" };
  }

  const hash = await sha256(bytes);
  if (declared.sha256Hex !== null && declared.sha256Hex !== hash) return { ok: false, reason: "hash_mismatch" };

  try {
    const { width, height } = imageSize(bytes);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) throw new Error("no size");
    return { ok: true, sha256Hex: hash, width, height };
  } catch {
    return { ok: false, reason: "unreadable_image" };
  }
}
