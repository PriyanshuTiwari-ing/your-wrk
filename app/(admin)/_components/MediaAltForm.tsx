"use client";

import { useState, useTransition, type SubmitEvent } from "react";
import { updateMediaAltAction } from "../admin/(protected)/media/actions";
import { field, formText, label, secondaryButton } from "./styles";

export function MediaAltForm({ id, alt }: { id: string; alt: string }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = formText(event.currentTarget, "alt");
    setMessage(null);
    startTransition(async () => {
      const result = await updateMediaAltAction({ id, alt: value });
      setMessage(result.ok ? "Saved." : result.error.message);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2" aria-busy={pending}>
      <label className="flex flex-col gap-1">
        <span className={label}>Alt text</span>
        <input name="alt" type="text" maxLength={300} defaultValue={alt} className={field} />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={secondaryButton}>
          Save
        </button>
        <span role="status" className="tabular-meta text-meta text-ink">
          {message}
        </span>
      </div>
    </form>
  );
}
