"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { changeLeadStatusAction } from "../admin/(protected)/leads/actions";
import { field, label, primaryButton } from "./styles";

type Props = { id: string; version: number; status: string; statuses: readonly string[] };

export function LeadStatusForm({ id, version, status, statuses }: Props) {
  const router = useRouter();
  const [result, action, pending] = useActionState(changeLeadStatusAction, null);
  // After a successful change the page is refreshed with the new version; until it arrives, use the action's answer.
  const saved = result?.ok && result.data.version >= version ? result.data : null;
  const current = { version: saved?.version ?? version, status: saved?.status ?? status };

  useEffect(() => {
    if (result?.ok) router.refresh();
  }, [result, router]);

  const message = result && !result.ok ? result.error.message : result?.ok && result.data.changed ? "Status updated." : null;

  return (
    <form action={action} className="flex flex-col gap-4" aria-busy={pending}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="expectedVersion" value={current.version} />
      <label className="flex flex-col gap-2">
        <span className={label}>Status</span>
        <select name="status" defaultValue={current.status} key={current.status} className={field}>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Save status"}
        </button>
        <p role={result && !result.ok ? "alert" : "status"} className="tabular-meta text-meta text-ink">
          {message}
        </p>
      </div>
      {result && !result.ok && result.error.code === "CONFLICT" ? (
        <button type="button" className="tabular-meta w-fit text-meta text-ink underline" onClick={() => { router.refresh(); }}>
          Reload this lead
        </button>
      ) : null}
    </form>
  );
}
