"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type SubmitEvent } from "react";
import {
  addAdminAction,
  changePasswordAction,
  regenerateBackupCodesAction,
  revokeSessionAction,
  signOutEverywhereAction,
} from "../admin/(protected)/security/actions";
import { needsReauth, reauthUrl } from "./reauth";
import { field, formText, label, primaryButton, secondaryButton } from "./styles";

type Failed = { error: { message: string; details?: Record<string, string> | undefined } };

/** Runs an action, then handles the common answers: sign in again, or an error message. */
function useAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  function run<T>(work: () => Promise<{ ok: true; data: T } | ({ ok: false } & Failed)>, onOk: (data: T) => string | undefined) {
    setMessage(null);
    startTransition(async () => {
      const result = await work();
      if (result.ok) { setMessage(onOk(result.data) ?? "Done."); return; }
      if (needsReauth(result.error)) { router.push(reauthUrl() as "/admin/login"); return; }
      setMessage(result.error.message);
    });
  }
  return { router, pending, message, run };
}

const Status = ({ message }: { message: string | null }) => (
  <p role="status" className="tabular-meta text-meta text-ink">
    {message}
  </p>
);

export type SessionItem = { id: string; current: boolean; createdAt: string; expiresAt: string; userAgent: string; ipAddress: string };

export function SessionList({ sessions }: { sessions: SessionItem[] }) {
  const { router, pending, message, run } = useAction();
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col">
        {sessions.map((session) => (
          <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline py-3">
            <span className="flex flex-col gap-1">
              <span className="text-body text-ink">
                {session.userAgent || "Unknown device"}
                {session.current ? " (this one)" : ""}
              </span>
              <span className="tabular-meta text-meta text-muted">
                {session.ipAddress || "unknown address"} · signed in {session.createdAt} · until {session.expiresAt}
              </span>
            </span>
            <button
              type="button"
              disabled={pending}
              className={secondaryButton}
              onClick={() => { run(
                  () => revokeSessionAction({ id: session.id }),
                  (data) => {
                    if (data.signedOut) router.replace("/admin/login");
                    else router.refresh();
                    return data.signedOut ? undefined : "Session revoked.";
                  },
                ); }
              }
            >
              {session.current ? "Sign out" : "Revoke"}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          disabled={pending}
          className={secondaryButton}
          onClick={() => { run(
              () => signOutEverywhereAction(),
              () => {
                router.replace("/admin/login");
                return undefined;
              },
            ); }
          }
        >
          Sign out everywhere
        </button>
        <Status message={message} />
      </div>
    </div>
  );
}

export function ChangePasswordForm() {
  const { pending, message, run } = useAction();
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = { currentPassword: formText(form, "currentPassword"), newPassword: formText(form, "newPassword") };
    run(
      () => changePasswordAction(input),
      () => {
        form.reset();
        return "Password changed. Your other sessions were signed out.";
      },
    );
  }
  return (
    <form onSubmit={submit} className="flex max-w-[28rem] flex-col gap-4" aria-busy={pending}>
      <label className="flex flex-col gap-2">
        <span className={label}>Current password</span>
        <input name="currentPassword" type="password" required maxLength={128} autoComplete="current-password" className={field} />
      </label>
      <label className="flex flex-col gap-2">
        <span className={label}>New password (12 to 128 characters)</span>
        <input name="newPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password" className={field} />
      </label>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={primaryButton}>
          Change password
        </button>
        <Status message={message} />
      </div>
    </form>
  );
}

export function BackupCodesForm() {
  const { pending, message, run } = useAction();
  const [codes, setCodes] = useState<string[]>([]);
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = formText(form, "password");
    setCodes([]);
    run(
      () => regenerateBackupCodesAction({ password }),
      (data) => {
        form.reset();
        setCodes(data.backupCodes);
        return "New codes. The old ones no longer work. Save these now: they are shown once.";
      },
    );
  }
  return (
    <form onSubmit={submit} className="flex max-w-[28rem] flex-col gap-4" aria-busy={pending}>
      <label className="flex flex-col gap-2">
        <span className={label}>Password</span>
        <input name="password" type="password" required maxLength={128} autoComplete="current-password" className={field} />
      </label>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={secondaryButton}>
          Regenerate backup codes
        </button>
        <Status message={message} />
      </div>
      {codes.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2 rounded-control border border-strong p-4 font-mono text-body text-ink">
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}

export function AddAdminForm() {
  const { pending, message, run } = useAction();
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = { email: formText(form, "email"), password: formText(form, "password") };
    run(
      () => addAdminAction(input),
      () => {
        form.reset();
        return "Admin created. They set up two-factor when they first sign in.";
      },
    );
  }
  return (
    <form onSubmit={submit} className="flex max-w-[28rem] flex-col gap-4" aria-busy={pending}>
      <label className="flex flex-col gap-2">
        <span className={label}>Email</span>
        <input name="email" type="email" required maxLength={254} autoComplete="off" className={field} />
      </label>
      <label className="flex flex-col gap-2">
        <span className={label}>First password (12 to 128 characters)</span>
        <input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" className={field} />
      </label>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={secondaryButton}>
          Add admin
        </button>
        <Status message={message} />
      </div>
    </form>
  );
}
