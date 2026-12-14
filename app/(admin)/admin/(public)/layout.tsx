import type { ReactNode } from "react";

/** Sign-in and two-factor setup. No guard here: an admin has to be able to reach these without being signed in. */
export default function PublicAdminLayout({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex min-h-dvh w-full max-w-[28rem] flex-col justify-center gap-8 px-6 py-16">{children}</main>;
}
