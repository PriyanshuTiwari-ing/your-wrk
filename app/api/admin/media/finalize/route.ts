import { AppError } from "@/server/errors";
import { jsonError } from "@/server/result";
import { requireAdmin } from "@/server/security/auth-guard";
import { assertAdminOrigin } from "@/server/security/admin-origin";
import { HttpError, parseJson } from "@/server/security/request";
import { finalizeMedia } from "@/server/services/media";
import { Uuid } from "@/server/validators/common";
import { z } from "@/shared/zod";

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const Body = z.strictObject({ id: Uuid });

/**
 * POST /api/admin/media/finalize: reads the uploaded object back from R2 and verifies it (size, magic bytes, hash,
 * dimensions). A good file becomes `verified`; anything else is deleted from the bucket and answers 400.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    await requireAdmin();
    assertAdminOrigin(request);
    const { id } = await parseJson(request, Body, { maxBytes: 512 });
    return Response.json(await finalizeMedia(id), { headers: NO_STORE });
  } catch (error) {
    if (error instanceof HttpError) {
      return jsonError(new AppError("VALIDATION", { publicMessage: "That request could not be read." }));
    }
    return jsonError(error);
  }
}
