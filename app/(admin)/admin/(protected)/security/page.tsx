import { headers } from "next/headers";
import { Suspense } from "react";
import { auth } from "@/server/auth/auth";
import { getSession } from "@/server/security/auth-guard";
import { requireAdminPage } from "@/server/security/auth-guard-page";
import { AddAdminForm, BackupCodesForm, ChangePasswordForm, SessionList, type SessionItem } from "../../../_components/SecurityPanels";

const stamp = (date: Date | string) => `${new Date(date).toISOString().slice(0, 16).replace("T", " ")} UTC`;

async function Panels() {
  await requireAdminPage();
  const current = await getSession();
  const sessions = await auth.api.listSessions({ headers: await headers() });
  // Tokens stay on the server: the browser gets an id, and the action looks the token up again among this admin's own sessions.
  const items: SessionItem[] = sessions
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((session) => ({
      id: session.id,
      current: session.id === current?.session.id,
      createdAt: stamp(session.createdAt),
      expiresAt: stamp(session.expiresAt),
      userAgent: (session.userAgent ?? "").slice(0, 120),
      ipAddress: session.ipAddress ?? "",
    }));

  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col gap-4">
        <h2 className="text-h3 font-display text-ink">Active sessions</h2>
        <SessionList sessions={items} />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-h3 font-display text-ink">Password</h2>
        <p className="tabular-meta text-meta text-muted">Needs a recent sign-in. Other sessions are signed out.</p>
        <ChangePasswordForm />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-h3 font-display text-ink">Backup codes</h2>
        <BackupCodesForm />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-h3 font-display text-ink">Add another admin</h2>
        <p className="tabular-meta text-meta text-muted">Needs a recent sign-in.</p>
        <AddAdminForm />
      </section>
    </div>
  );
}

export default function SecurityPage() {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-h2 font-display text-ink">Security</h1>
      <Suspense fallback={<p className="tabular-meta text-meta text-muted">Loading…</p>}>
        <Panels />
      </Suspense>
    </div>
  );
}
