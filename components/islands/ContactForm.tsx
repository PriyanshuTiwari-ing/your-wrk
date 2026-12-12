"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { contactForm } from "@/data/portfolio";

type Status = "idle" | "sending" | "success" | "failed" | "rejected" | "rateLimited";

const field =
  "min-h-11 w-full rounded-control border border-strong bg-canvas px-4 py-2.5 text-body text-ink transition-colors duration-[160ms] ease-editorial hover:border-ink";
const label = "tabular-meta text-meta text-muted";

/**
 * Contact form. `company` is a honeypot (visually hidden, skipped by keyboard and
 * assistive tech) and `startedAt` is the time the form appeared; the server
 * rejects a filled honeypot or a submission under 3 seconds.
 */
export function ContactForm() {
  const [status, setStatus] = useState<Status>("idle");
  const startedAt = useRef(0);
  const confirmation = useRef<HTMLDivElement>(null);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  useEffect(() => {
    if (status === "success") confirmation.current?.focus();
  }, [status]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    const data = new FormData(event.currentTarget);
    const text = (key: string) => {
      const value = data.get(key);
      return typeof value === "string" ? value : "";
    };
    const subject = text("subject").trim();

    setStatus("sending");
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: text("name"),
          email: text("email"),
          ...(subject ? { subject } : {}),
          message: text("message"),
          company: text("company"),
          startedAt: startedAt.current,
        }),
      });
      if (response.ok) setStatus("success");
      else if (response.status === 422 || response.status === 413) setStatus("rejected");
      else if (response.status === 429) setStatus("rateLimited");
      else setStatus("failed");
    } catch {
      setStatus("failed");
    }
  }

  if (status === "success") {
    return (
      <div
        ref={confirmation}
        tabIndex={-1}
        role="status"
        className="flex min-h-11 flex-col gap-2 border-t border-hairline pt-6 outline-none"
      >
        <p className="text-h3 text-ink">{contactForm.success.title}</p>
        <p className="tabular-meta text-meta text-muted">{contactForm.success.body}</p>
      </div>
    );
  }

  const error =
    status === "failed"
      ? contactForm.errors.failed
      : status === "rejected"
        ? contactForm.errors.rejected
        : status === "rateLimited"
          ? contactForm.errors.rateLimited
          : null;
  const sending = status === "sending";

  return (
    <form onSubmit={(event) => void submit(event)} className="flex max-w-[44rem] flex-col gap-6" aria-busy={sending}>
      <p className="text-lead text-ink">{contactForm.leadIn}</p>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className={label}>{contactForm.fields.name}</span>
          <input name="name" type="text" required maxLength={100} autoComplete="name" className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className={label}>{contactForm.fields.email}</span>
          <input name="email" type="email" required maxLength={254} autoComplete="email" className={field} />
        </label>
      </div>

      <label className="flex flex-col gap-2">
        <span className={label}>{contactForm.fields.subject}</span>
        <input name="subject" type="text" maxLength={150} autoComplete="off" className={field} />
      </label>

      <label className="flex flex-col gap-2">
        <span className={label}>{contactForm.fields.message}</span>
        <textarea name="message" required maxLength={5000} rows={6} className={`${field} min-h-40 resize-y`} />
      </label>

      {/* Honeypot: out of flow (sr-only is absolutely positioned), so it cannot move the layout. */}
      <div aria-hidden="true" className="sr-only">
        <input name="company" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" defaultValue="" />
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={sending}
          className="inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-control bg-accent px-5 text-ui text-accent-ink transition-colors duration-[160ms] ease-editorial hover:bg-accent-hover active:scale-[0.97] disabled:cursor-progress disabled:opacity-70"
        >
          {sending ? contactForm.sending : contactForm.submit}
          {sending ? null : <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden="true" />}
        </button>
        <p role={error ? "alert" : undefined} className="tabular-meta text-meta text-ink">
          {error}
        </p>
      </div>
    </form>
  );
}
