"use client";

import { Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for insecure contexts: select a temporary field and copy.
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    // Deliberate fallback for browsers without the async Clipboard API.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    const ok = document.execCommand("copy");
    field.remove();
    return ok;
  }
}

/** Copies the address and confirms inline, right next to the trigger. No toast. */
export function CopyEmailButton({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => { window.clearTimeout(timer.current); }, []);

  async function copy() {
    if (!(await writeClipboard(email))) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setCopied(false); }, 2000);
  }

  return (
    <button
      type="button"
      onClick={() => {
        void copy();
      }}
      className="group inline-flex min-h-11 select-none items-center gap-3 rounded-control border border-strong px-4 text-ui text-ink transition-colors duration-[160ms] ease-editorial hover:border-ink active:scale-[0.97]"
    >
      <Copy className="size-4 text-muted" strokeWidth={1.5} aria-hidden="true" />
      <span>{email}</span>
      <span
        className="tabular-meta text-meta min-w-[4.5rem] text-left text-muted"
        role="status"
        aria-live="polite"
      >
        {copied ? "Copied ✓" : "Copy"}
      </span>
    </button>
  );
}
