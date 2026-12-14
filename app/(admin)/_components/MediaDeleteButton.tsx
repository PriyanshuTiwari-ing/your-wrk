"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteMediaAction } from "../admin/(protected)/media/actions";
import { needsReauth, reauthUrl } from "./reauth";
import { secondaryButton } from "./styles";

export function MediaDeleteButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function remove() {
    startTransition(async () => {
      const result = await deleteMediaAction({ id });
      if (result.ok) { router.refresh(); return; }
      if (needsReauth(result.error)) { router.push(reauthUrl() as "/admin/login"); return; }
      setMessage(result.error.message);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {confirm ? (
        <>
          <button type="button" disabled={pending} className={secondaryButton} onClick={remove}>
            Yes, delete
          </button>
          <button type="button" className={secondaryButton} onClick={() => { setConfirm(false); }}>
            Keep
          </button>
        </>
      ) : (
        <button type="button" className={secondaryButton} onClick={() => { setConfirm(true); }}>
          Delete
        </button>
      )}
      <span role="alert" className="tabular-meta text-meta text-ink">
        {message}
      </span>
    </div>
  );
}
