import "server-only";
import { redirect } from "next/navigation";
import { AppError } from "@/server/errors";
import { getSession, requireAdmin, type AdminIdentity } from "@/server/security/auth-guard";

/**
 * `requireAdmin` for pages and layouts, which answer a failure with a redirect instead of an error:
 *  - no session, or not an admin or banned: the sign-in page;
 *  - an admin without two-factor yet: the two-factor setup page.
 * Pages call this themselves; the layout's call is a convenience and does not replace it, because a layout
 * does not run again when the visitor navigates between pages.
 */
export async function requireAdminPage({ mfa = true }: { mfa?: boolean } = {}): Promise<AdminIdentity> {
  try {
    return await requireAdmin({ mfa });
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === "UNAUTHORIZED") redirect("/admin/login");
    if (error.code === "FORBIDDEN") {
      const session = await getSession();
      const needsSetup =
        mfa && session?.user.role === "admin" && session.user.banned !== true && session.user.twoFactorEnabled !== true;
      redirect(needsSetup ? "/admin/security/setup" : "/admin/login?error=forbidden");
    }
    throw error;
  }
}
