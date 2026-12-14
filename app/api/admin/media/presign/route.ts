import { AppError } from "@/server/errors";
import { jsonError } from "@/server/result";
import { requireAdmin } from "@/server/security/auth-guard";
import { HttpError, parseJson } from "@/server/security/request";
import { assertAdminOrigin } from "@/server/security/admin-origin";
import { createPresign, PresignInput } from "@/server/services/media";

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

/**
 * POST /api/admin/media/presign: an admin asks to upload one image. Creates a pending media row and returns a
 * two-minute signed PUT URL for it. The declared type and size only choose what the URL allows; finalize checks
 * what was actually uploaded.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    await requireAdmin();
    assertAdminOrigin(request);
    const body = await parseJson(request, PresignInput, { maxBytes: 2 * 1024 });
    return Response.json(await createPresign(body), { status: 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof HttpError) {
      return jsonError(new AppError("VALIDATION", { publicMessage: "That request could not be read." }));
    }
    return jsonError(error);
  }
}
