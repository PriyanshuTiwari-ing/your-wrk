import type { Metadata } from "next";
import type { ReactNode } from "react";

/**
 * The admin area's own shell. It sits under the root layout (document, fonts, theme) and not under the public
 * site's chrome, so it loads no Lenis, no Motion and no site header or footer. It never appears in search results.
 * Authorization is in the (protected) layout and in every page: see server/security/auth-guard.ts.
 */
export const metadata: Metadata = {
  title: { absolute: "Admin" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-dvh bg-canvas text-ink">{children}</div>;
}
