"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { primaryButton } from "./styles";

const TYPES = ["image/avif", "image/webp", "image/png", "image/jpeg"];
const MAX_BYTES = 8_388_608;

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Api = { message?: string; id?: string; uploadUrl?: string; headers?: Record<string, string> };

/** Uploads one image: ask for a signed URL, PUT the file straight to R2, then ask the server to verify it. */
export function MediaUpload() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setMessage(null);
    try {
      if (!TYPES.includes(file.type)) throw new Error("Choose an AVIF, WebP, PNG or JPEG image.");
      if (file.size < 1 || file.size > MAX_BYTES) throw new Error("The image must be under 8 MB.");

      const presign = await fetch("/api/admin/media/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mimeType: file.type, byteSize: file.size, sha256Hex: await sha256Hex(file) }),
      });
      const signed = (await presign.json()) as Api;
      if (!presign.ok || !signed.uploadUrl || !signed.id) throw new Error(signed.message ?? "Couldn't start the upload.");

      const put = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!put.ok) throw new Error("The upload didn't go through.");

      const finalize = await fetch("/api/admin/media/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: signed.id }),
      });
      if (!finalize.ok) throw new Error(((await finalize.json()) as Api).message ?? "The file couldn't be verified.");

      setMessage("Uploaded and verified.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <input
        ref={input}
        type="file"
        accept={TYPES.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-label="Image file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <button type="button" disabled={busy} className={primaryButton} onClick={() => input.current?.click()}>
        {busy ? "Uploading…" : "Upload an image"}
      </button>
      <p role={message && !message.startsWith("Uploaded") ? "alert" : "status"} className="tabular-meta text-meta text-ink">
        {message}
      </p>
    </div>
  );
}
