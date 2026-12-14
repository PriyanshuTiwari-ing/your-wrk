import { AppError } from "@/server/errors";
import { jsonError } from "@/server/result";
import { listLeads } from "@/server/services/admin-leads";
import { requireAdmin } from "@/server/security/auth-guard";
import { encodeCursor } from "@/server/validators/common";
import { LeadListQuery } from "@/server/validators/leads";

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

/**
 * GET /api/admin/leads?status=&cursor=&limit= : the same list as the admin page, as JSON, for tooling.
 * The session is checked here (the proxy does not protect it) and again inside the service.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    await requireAdmin();
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const query = LeadListQuery.safeParse(params);
    if (!query.success) throw new AppError("VALIDATION", { details: { query: "Invalid query." } });

    const page = await listLeads(query.data);
    return Response.json(
      { leads: page.rows, nextCursor: page.nextCursor ? encodeCursor(page.nextCursor) : null },
      { headers: NO_STORE },
    );
  } catch (error) {
    return jsonError(error);
  }
}
