"use server";

import { AppError, toPublicError } from "@/server/errors";
import type { ActionResult } from "@/server/result";
import { updateLeadStatus, type StatusChangeResult } from "@/server/services/admin-leads";
import { LeadStatusUpdate } from "@/server/validators/leads";

/**
 * Changes a lead's status. Every argument is validated here, and the admin is re-checked inside the service
 * (adminTx): a Server Action is a public endpoint, whatever page renders the form.
 */
export async function changeLeadStatusAction(_previous: unknown, formData: FormData): Promise<ActionResult<StatusChangeResult>> {
  try {
    const parsed = LeadStatusUpdate.safeParse({
      id: formData.get("id"),
      expectedVersion: formData.get("expectedVersion"),
      status: formData.get("status"),
    });
    if (!parsed.success) throw new AppError("VALIDATION", { details: { status: "Choose a status." } });
    return { ok: true, data: await updateLeadStatus(parsed.data) };
  } catch (error) {
    return { ok: false, error: toPublicError(error) };
  }
}
