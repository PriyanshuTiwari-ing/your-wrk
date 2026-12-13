"use client";

import { useRouter } from "next/navigation";
import { useState, type SubmitEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { safeAdminNext } from "@/shared/admin-next";
import { field, formText, label, primaryButton, secondaryButton } from "./styles";

type Step = "password" | "totp" | "backup";

const MESSAGES = {
  failed: "Sign-in failed. Check your email and password and try again.",
  code: "That code didn't work. Check it and try again.",
  rateLimited: "Too many attempts. Wait a minute and try again.",
  forbidden: "That account can't use the admin area.",
  passkey: "Passkey sign-in didn't work. Use your password instead.",
} as const;

type AuthError = { status?: number } | null | undefined;
const messageFor = (error: AuthError, fallback: string) => (error?.status === 429 ? MESSAGES.rateLimited : fallback);

export function LoginForm({ next, forbidden, reauth = false }: { next: string; forbidden: boolean; reauth?: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("password");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(forbidden ? MESSAGES.forbidden : null);
  const notice = reauth ? "For this change, sign in again to confirm it's you." : null;

  function done() {
    // Checked again here: `next` arrives as a prop, but a navigation target is worth one more look.
    router.replace(safeAdminNext(next) as "/admin");
    router.refresh();
  }

  async function run(action: () => Promise<{ error?: AuthError; data?: unknown }>, fallback: string, onData?: (data: unknown) => boolean) {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (result.error) setError(messageFor(result.error, fallback));
      else if (!onData?.(result.data)) done();
    } catch {
      setError(fallback);
    } finally {
      setBusy(false);
    }
  }

  function submitPassword(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = formText(event.currentTarget, "email");
    const password = formText(event.currentTarget, "password");
    void run(
      () => authClient.signIn.email({ email, password }),
      MESSAGES.failed,
      (response) => {
        const needsSecondFactor = (response as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect === true;
        if (needsSecondFactor) setStep("totp");
        return needsSecondFactor;
      },
    );
  }

  function submitCode(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = formText(event.currentTarget, "code").replace(/\s+/g, "");
    void run(
      () => (step === "backup" ? authClient.twoFactor.verifyBackupCode({ code }) : authClient.twoFactor.verifyTotp({ code })),
      MESSAGES.code,
    );
  }

  const status = error ? (
    <p role="alert" className="tabular-meta text-meta text-ink">
      {error}
    </p>
  ) : null;

  if (step !== "password") {
    const backup = step === "backup";
    return (
      <form onSubmit={submitCode} className="flex flex-col gap-6" aria-busy={busy}>
        <p className="text-lead text-ink">
          {backup ? "Enter one of your backup codes." : "Enter the 6-digit code from your authenticator app."}
        </p>
        <label className="flex flex-col gap-2">
          <span className={label}>{backup ? "Backup code" : "Code"}</span>
          <input
            name="code"
            type="text"
            required
            maxLength={backup ? 32 : 8}
            inputMode={backup ? "text" : "numeric"}
            autoComplete="one-time-code"
            className={field}
          />
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={busy} className={primaryButton}>
            {busy ? "Checking…" : "Verify"}
          </button>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => {
              setError(null);
              setStep(backup ? "totp" : "backup");
            }}
          >
            {backup ? "Use the app code" : "Use a backup code"}
          </button>
        </div>
        {status}
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {notice ? <p className="text-lead text-ink">{notice}</p> : null}
      <form onSubmit={submitPassword} className="flex flex-col gap-6" aria-busy={busy}>
        <label className="flex flex-col gap-2">
          <span className={label}>Email</span>
          <input name="email" type="email" required maxLength={254} autoComplete="username webauthn" className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className={label}>Password</span>
          <input name="password" type="password" required maxLength={128} autoComplete="current-password" className={field} />
        </label>
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <button
        type="button"
        disabled={busy}
        className={secondaryButton}
        onClick={() => void run(() => authClient.signIn.passkey(), MESSAGES.passkey)}
      >
        Sign in with a passkey
      </button>
      {status}
    </div>
  );
}
