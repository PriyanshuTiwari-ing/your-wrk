import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { requireAdminPage } from "@/server/security/auth-guard-page";
import { SignOutButton } from "../../_components/SignOutButton";

/**
 * Everything in the admin area except the sign-in and setup pages. The check is a convenience for the redirect
 * and for the signed-in email in the header: a layout does not run again on client navigation, so every page
 * under here calls requireAdmin (or adminTx) itself.
 */
async function Shell({ children }: { children: ReactNode }) {
  const admin = await requireAdminPage();
  return (
    <>
      <header className="border-b border-hairline">
        <div className="mx-auto flex min-h-14 w-full max-w-[72rem] flex-wrap items-center justify-between gap-4 px-6 py-2">
          <nav aria-label="Admin" className="flex items-center gap-6">
            <Link href="/admin" className="text-ui text-ink">
              Admin
            </Link>
            <Link href="/admin/leads" className="text-ui text-muted hover:text-ink">
              Leads
            </Link>
            <Link href="/admin/case-studies" className="text-ui text-muted hover:text-ink">
              Case studies
            </Link>
            <Link href="/admin/media" className="text-ui text-muted hover:text-ink">
              Media
            </Link>
            <Link href="/admin/security" className="text-ui text-muted hover:text-ink">
              Security
            </Link>
          </nav>
          <div className="flex items-center gap-4">
            <span className="tabular-meta text-meta text-muted">{admin.email}</span>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-[72rem] px-6 py-10">
        {children}
      </main>
    </>
  );
}

export default function ProtectedAdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<p className="tabular-meta px-6 py-10 text-meta text-muted">Loading…</p>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
