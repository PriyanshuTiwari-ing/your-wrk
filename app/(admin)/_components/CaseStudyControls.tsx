"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  archiveCaseStudyAction,
  deleteCaseStudyAction,
  publishCaseStudyAction,
  rollbackCaseStudyAction,
  unpublishCaseStudyAction,
} from "../admin/(protected)/case-studies/actions";
import { needsReauth, reauthUrl } from "./reauth";
import { primaryButton, secondaryButton } from "./styles";

type Props = { id: string; version: number; status: string };

export function CaseStudyControls({ id, version, status }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function run(action: (input: { id: string; expectedVersion: number }) => ReturnType<typeof publishCaseStudyAction>, after?: () => void) {
    setMessage(null);
    startTransition(async () => {
      const result = await action({ id, expectedVersion: version });
      if (!result.ok) {
        if (needsReauth(result.error)) router.push(reauthUrl() as "/admin/login");
        else setMessage(result.error.message);
        return;
      }
      if (after) after();
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        {status === "published" ? (
          <button type="button" disabled={pending} className={secondaryButton} onClick={() => { run(unpublishCaseStudyAction); }}>
            Unpublish
          </button>
        ) : (
          <button type="button" disabled={pending} className={primaryButton} onClick={() => { run(publishCaseStudyAction); }}>
            Publish
          </button>
        )}
        {status !== "archived" ? (
          <button type="button" disabled={pending} className={secondaryButton} onClick={() => { run(archiveCaseStudyAction); }}>
            Archive
          </button>
        ) : null}
        {confirmDelete ? (
          <>
            <button
              type="button"
              disabled={pending}
              className={secondaryButton}
              onClick={() => { run(deleteCaseStudyAction, () => { router.replace("/admin/case-studies"); }); }}
            >
              Yes, delete
            </button>
            <button type="button" className={secondaryButton} onClick={() => { setConfirmDelete(false); }}>
              Keep
            </button>
          </>
        ) : (
          <button type="button" disabled={pending} className={secondaryButton} onClick={() => { setConfirmDelete(true); }}>
            Delete
          </button>
        )}
      </div>
      <p role={message ? "alert" : "status"} className="tabular-meta text-meta text-ink">
        {message}
      </p>
    </div>
  );
}

export function RestoreButton({ id, version, toVersion }: { id: string; version: number; toVersion: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <span className="flex items-center gap-3">
      <button
        type="button"
        disabled={pending}
        className={secondaryButton}
        onClick={() => { startTransition(async () => {
            const result = await rollbackCaseStudyAction({ id, expectedVersion: version, toVersion });
            if (!result.ok) setMessage(result.error.message);
            else router.refresh();
          }); }
        }
      >
        Restore
      </button>
      {message ? (
        <span role="alert" className="tabular-meta text-meta text-ink">
          {message}
        </span>
      ) : null}
    </span>
  );
}
