"use server";

import { toPublicError } from "@/server/errors";
import type { ActionResult } from "@/server/result";
import { deleteMedia, updateMediaAlt } from "@/server/services/media";
import { Uuid } from "@/server/validators/common";
import { MULTI_LINE, SINGLE_LINE } from "@/shared/validators/text";
import { z } from "@/shared/zod";

const AltInput = z.strictObject({
  id: Uuid,
  /** Plain text, one line. An empty value clears the alt text. */
  alt: z.string().trim().max(300).regex(SINGLE_LINE).regex(MULTI_LINE),
});

/** Saves the alt text of a verified asset. Validated here; the admin is re-checked inside the service. */
export async function updateMediaAltAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = AltInput.safeParse(input);
    if (!parsed.success) return { ok: false, error: { code: "VALIDATION", message: "Alt text is one line of up to 300 characters." } };
    await updateMediaAlt(parsed.data.id, parsed.data.alt === "" ? null : parsed.data.alt);
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    return { ok: false, error: toPublicError(error) };
  }
}

/** Deletes an asset. Needs a fresh session: an old one answers with `details.reauth`, and the browser asks to sign in again. */
export async function deleteMediaAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.strictObject({ id: Uuid }).safeParse(input);
    if (!parsed.success) return { ok: false, error: { code: "VALIDATION", message: "That image can't be found." } };
    await deleteMedia(parsed.data.id);
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    return { ok: false, error: toPublicError(error) };
  }
}
