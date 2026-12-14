import "server-only";
import { insertAudit } from "@/server/db/queries/audit";
import { deleteById, getById, insertPending, listVerified, markRejected, markVerified, setAlt, type MediaAsset } from "@/server/db/queries/media";
import { MAX_MEDIA_BYTES } from "@/server/db/schema/content";
import { AppError } from "@/server/errors";
import { adminTx, freshAdminTx } from "@/server/security/auth-guard";
import { deleteObject, headObject, presignPut, publicUrl, readObject, PRESIGN_EXPIRES_SECONDS } from "@/server/storage/r2";
import { ALLOWED_IMAGE_TYPES, EXTENSIONS, verifyImage, type AllowedImageType } from "@/server/storage/verify-image";
import { z } from "@/shared/zod";
import { logger } from "@/server/log/logger";

/**
 * Admin media uploads. The browser PUTs the file straight to R2 with a signed URL; nothing it declares (type, size,
 * hash) is trusted. `finalizeMedia` reads the object back and checks it: the size from R2, the type from the file's
 * magic bytes, the hash from the bytes, the dimensions from the image header. A file that fails is deleted from the
 * bucket and recorded as rejected. Network calls to R2 happen outside any database transaction.
 */

export const PresignInput = z.strictObject({
  mimeType: z.enum(ALLOWED_IMAGE_TYPES),
  byteSize: z.number().int().min(1).max(MAX_MEDIA_BYTES),
  /** Optional: if given, the finished upload must hash to it. */
  sha256Hex: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
});
export type PresignInput = z.infer<typeof PresignInput>;

export type PresignResult = { id: string; uploadUrl: string; expiresIn: number; headers: { "Content-Type": string } };

/** media/<yyyy>/<uuid>.<ext>: the name is ours, never the visitor's. */
export function newKey(mimeType: AllowedImageType, id: string, now: Date = new Date()): string {
  return `media/${now.getUTCFullYear()}/${id}.${EXTENSIONS[mimeType]}`;
}

export async function createPresign(input: PresignInput): Promise<PresignResult> {
  const id = crypto.randomUUID();
  const key = newKey(input.mimeType, id);
  await adminTx(async (tx, admin) => {
    await insertPending(tx, {
      id,
      r2Key: key,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
      sha256Hex: input.sha256Hex ?? null,
      createdBy: admin.userId,
    });
  });
  const uploadUrl = await presignPut({ key, contentType: input.mimeType, contentLength: input.byteSize });
  return { id, uploadUrl, expiresIn: PRESIGN_EXPIRES_SECONDS, headers: { "Content-Type": input.mimeType } };
}

export type FinalizeResult = { id: string; status: "verified"; width: number; height: number; url: string };

async function settle(id: string, outcome: { verified: { sha256Hex: string; width: number; height: number } } | { rejected: string }): Promise<void> {
  await adminTx(async (tx, admin) => {
    const verified = "verified" in outcome;
    const changed = verified ? await markVerified(tx, id, outcome.verified) : await markRejected(tx, id);
    if (!changed) return; // someone else settled it first
    await insertAudit(tx, {
      actorType: "admin",
      actorId: admin.userId,
      action: verified ? "media.verified" : "media.rejected",
      targetType: "media_asset",
      targetId: id,
      metadata: verified ? {} : { reason: outcome.rejected },
    });
  });
}

/**
 * Checks an uploaded object and either marks it verified or deletes it and marks it rejected (400). If nothing has
 * been uploaded yet it answers 400 and leaves the asset pending, so the browser can try again within the window.
 */
export async function finalizeMedia(id: string): Promise<FinalizeResult> {
  const asset = await adminTx((tx) => getById(tx, id));
  if (!asset) throw new AppError("NOT_FOUND");
  if (asset.uploadStatus === "verified") return toResult(asset);
  if (asset.uploadStatus === "rejected") throw rejection();

  const reject = async (reason: string): Promise<never> => {
    try {
      await deleteObject(asset.r2Key);
    } catch {
      // The row is still marked rejected; an object left behind is only an orphan, and nothing links to it.
    }
    await settle(id, { rejected: reason });
    throw rejection();
  };

  const head = await headObject(asset.r2Key);
  if (!head) throw new AppError("VALIDATION", { publicMessage: "The file hasn't been uploaded yet." });
  if (head.size !== asset.byteSize || head.size > MAX_MEDIA_BYTES) return reject("size_mismatch");

  const bytes = await readObject(asset.r2Key);
  if (!bytes) throw new AppError("VALIDATION", { publicMessage: "The file hasn't been uploaded yet." });
  const verdict = await verifyImage(bytes, { mimeType: asset.mimeType, byteSize: asset.byteSize, sha256Hex: asset.sha256Hex });
  if (!verdict.ok) return reject(verdict.reason);

  await settle(id, { verified: { sha256Hex: verdict.sha256Hex, width: verdict.width, height: verdict.height } });
  return { id, status: "verified", width: verdict.width, height: verdict.height, url: publicUrl(asset.r2Key) };
}

const rejection = () => new AppError("VALIDATION", { publicMessage: "That file isn't a supported image, so it was removed." });

const toResult = (asset: MediaAsset): FinalizeResult => ({
  id: asset.id,
  status: "verified",
  width: asset.width ?? 0,
  height: asset.height ?? 0,
  url: publicUrl(asset.r2Key),
});

export type MediaItem = { id: string; url: string; alt: string | null; width: number | null; height: number | null; mimeType: string; byteSize: number };

export function listMedia(): Promise<MediaItem[]> {
  return adminTx(async (tx) =>
    (await listVerified(tx)).map((asset) => ({
      id: asset.id,
      url: publicUrl(asset.r2Key),
      alt: asset.alt,
      width: asset.width,
      height: asset.height,
      mimeType: asset.mimeType,
      byteSize: asset.byteSize,
    })),
  );
}

export function updateMediaAlt(id: string, alt: string | null): Promise<void> {
  return adminTx(async (tx, admin) => {
    if (!(await setAlt(tx, id, alt))) throw new AppError("NOT_FOUND");
    await insertAudit(tx, { actorType: "admin", actorId: admin.userId, action: "media.alt_updated", targetType: "media_asset", targetId: id });
  });
}

/**
 * Deletes an asset: the row and its audit entry first, then the object (best effort: an object left behind is an
 * orphan nothing links to). Needs a fresh session.
 */
export async function deleteMedia(id: string): Promise<void> {
  const key = await freshAdminTx(async (tx, admin) => {
    const removed = await deleteById(tx, id);
    if (!removed) throw new AppError("NOT_FOUND");
    await insertAudit(tx, { actorType: "admin", actorId: admin.userId, action: "media.deleted", targetType: "media_asset", targetId: id });
    return removed;
  });
  try {
    await deleteObject(key);
  } catch {
    logger.warn("media: could not delete a stored object after its row was removed");
  }
}
