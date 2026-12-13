import { and, desc, eq } from "drizzle-orm";
import { mediaAssets } from "../schema/content";
import type { Tx } from "@/server/db/tx";

/** Media asset queries. Run as app_admin: the public only ever sees verified assets, through case studies. */

export type MediaAsset = typeof mediaAssets.$inferSelect;
export type NewPendingMedia = {
  id: string;
  r2Key: string;
  mimeType: string;
  byteSize: number;
  /** The hash the browser says the file has, kept to be compared with the real one. */
  sha256Hex: string | null;
  createdBy: string;
};

export async function insertPending(tx: Tx, media: NewPendingMedia): Promise<void> {
  await tx.insert(mediaAssets).values({ ...media, uploadStatus: "pending" });
}

export async function getById(tx: Tx, id: string): Promise<MediaAsset | null> {
  const rows = await tx.select().from(mediaAssets).where(eq(mediaAssets.id, id)).limit(1);
  return rows[0] ?? null;
}

/** Marks a pending asset verified. Returns false when it was not pending any more. */
export async function markVerified(tx: Tx, id: string, facts: { sha256Hex: string; width: number; height: number }): Promise<boolean> {
  const rows = await tx
    .update(mediaAssets)
    .set({ uploadStatus: "verified", ...facts })
    .where(and(eq(mediaAssets.id, id), eq(mediaAssets.uploadStatus, "pending")))
    .returning({ id: mediaAssets.id });
  return rows.length > 0;
}

export async function markRejected(tx: Tx, id: string): Promise<boolean> {
  const rows = await tx
    .update(mediaAssets)
    .set({ uploadStatus: "rejected" })
    .where(and(eq(mediaAssets.id, id), eq(mediaAssets.uploadStatus, "pending")))
    .returning({ id: mediaAssets.id });
  return rows.length > 0;
}

export function listVerified(tx: Tx): Promise<MediaAsset[]> {
  return tx.select().from(mediaAssets).where(eq(mediaAssets.uploadStatus, "verified")).orderBy(desc(mediaAssets.createdAt), desc(mediaAssets.id));
}

export async function setAlt(tx: Tx, id: string, alt: string | null): Promise<boolean> {
  const rows = await tx.update(mediaAssets).set({ alt }).where(eq(mediaAssets.id, id)).returning({ id: mediaAssets.id });
  return rows.length > 0;
}
