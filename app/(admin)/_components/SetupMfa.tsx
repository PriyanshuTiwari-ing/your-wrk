"use client";

import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useState, type SubmitEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { field, formText, label, primaryButton, secondaryButton } from "./styles";

type Enrolment = { totpURI: string; backupCodes: string[] };
type Phase = "password" | "verify" | "codes";

const MESSAGES = {
  password: "That password isn't right.",
  code: "That code didn't work. Check your app's clock and try again.",
  rateLimited: "Too many attempts. Wait a minute and try again.",
  generic: "Something went wrong. Try again.",
  passkey: "The passkey wasn't added. Your browser or device may not support it.",
} as const;

const fail = (error: { status?: number } | null | undefined, fallback: string) =>
  error?.status === 429 ? MESSAGES.rateLimited : fallback;

export function SetupMfa() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("password");
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passkeyAdded, setPasskeyAdded] = useState(false);

  async function start(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = formText(event.currentTarget, "password");
    setBusy(true);
    setError(null);
    try {
      const { data, error: failure } = await authClient.twoFactor.enable({ password });
      if (failure || data.method !== "totp") setError(fail(failure, MESSAGES.password));
      else {
        setEnrolment({ totpURI: data.totpURI, backupCodes: data.backupCodes });
        setPhase("verify");
      }
    } catch {
      setError(MESSAGES.generic);
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = formText(event.currentTarget, "code").replace(/\s+/g, "");
    setBusy(true);
    setError(null);
    try {
      const { error: failure } = await authClient.twoFactor.verifyTotp({ code });
      if (failure) setError(fail(failure, MESSAGES.code));
      else setPhase("codes");
    } catch {
      setError(MESSAGES.generic);
    } finally {
      setBusy(false);
    }
  }

  async function addPasskey() {
    setBusy(true);
    setError(null);
    try {
      const { error: failure } = await authClient.passkey.addPasskey({ name: "Admin passkey" });
      if (failure) setError(MESSAGES.passkey);
      else setPasskeyAdded(true);
    } catch {
      setError(MESSAGES.passkey);
    } finally {
      setBusy(false);
    }
  }

  const status = error ? (
    <p role="alert" className="tabular-meta text-meta text-ink">
      {error}
    </p>
  ) : null;

  if (phase === "password" || !enrolment) {
    return (
      <form onSubmit={(event) => void start(event)} className="flex flex-col gap-6" aria-busy={busy}>
        <p className="text-lead text-ink">
          Admin sign-in needs two-factor authentication. Confirm your password to set it up with an authenticator app.
        </p>
        <label className="flex flex-col gap-2">
          <span className={label}>Password</span>
          <input name="password" type="password" required maxLength={128} autoComplete="current-password" className={field} />
        </label>
        <div className="flex items-center gap-4">
          <button type="submit" disabled={busy} className={primaryButton}>
            {busy ? "Checking…" : "Continue"}
          </button>
        </div>
        {status}
      </form>
    );
  }

  if (phase === "verify") {
    return (
      <form onSubmit={(event) => void verify(event)} className="flex flex-col gap-6" aria-busy={busy}>
        <p className="text-lead text-ink">Scan this code with your authenticator app, then enter the 6-digit code it shows.</p>
        <div className="w-fit rounded-control bg-white p-3" role="img" aria-label="Two-factor setup QR code">
          <QRCodeSVG value={enrolment.totpURI} size={176} marginSize={0} />
        </div>
        <label className="flex flex-col gap-2">
          <span className={label}>Code</span>
          <input name="code" type="text" required maxLength={8} inputMode="numeric" autoComplete="one-time-code" className={field} />
        </label>
        <div className="flex items-center gap-4">
          <button type="submit" disabled={busy} className={primaryButton}>
            {busy ? "Checking…" : "Enable two-factor"}
          </button>
        </div>
        {status}
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-lead text-ink">Two-factor is on. Save these backup codes now: they are shown once and each works once.</p>
      <ul className="grid grid-cols-2 gap-2 rounded-control border border-strong p-4 font-mono text-body text-ink">
        {enrolment.backupCodes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" disabled={busy || passkeyAdded} onClick={() => void addPasskey()} className={secondaryButton}>
          {passkeyAdded ? "Passkey added" : "Add a passkey (optional)"}
        </button>
        <button
          type="button"
          className={primaryButton}
          onClick={() => {
            router.replace("/admin");
            router.refresh();
          }}
        >
          I&apos;ve saved them, continue
        </button>
      </div>
      {status}
    </div>
  );
}
