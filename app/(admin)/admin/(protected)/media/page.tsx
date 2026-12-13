import Image from "next/image";
import { Suspense } from "react";
import { listMedia } from "@/server/services/media";
import { requireAdminPage } from "@/server/security/auth-guard-page";
import { MediaAltForm } from "../../../_components/MediaAltForm";
import { MediaDeleteButton } from "../../../_components/MediaDeleteButton";
import { MediaUpload } from "../../../_components/MediaUpload";

async function Grid() {
  await requireAdminPage();
  const items = await listMedia();
  if (items.length === 0) return <p className="text-body text-muted">No images yet.</p>;
  return (
    <ul className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <li key={item.id} className="flex flex-col gap-3">
          <div className="aspect-[16/10] overflow-hidden rounded-control border border-hairline bg-subtle">
            <Image
              src={item.url}
              alt={item.alt ?? ""}
              width={item.width ?? 800}
              height={item.height ?? 500}
              sizes="(min-width: 1024px) 22rem, (min-width: 640px) 50vw, 100vw"
              className="size-full object-cover"
            />
          </div>
          <p className="tabular-meta text-meta text-muted">
            {item.mimeType.replace("image/", "")} · {item.width}×{item.height} · {Math.round(item.byteSize / 1024)} KB
          </p>
          <MediaAltForm id={item.id} alt={item.alt ?? ""} />
          <MediaDeleteButton id={item.id} />
        </li>
      ))}
    </ul>
  );
}

export default function MediaPage() {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-h2 font-display text-ink">Media</h1>
      <MediaUpload />
      <Suspense fallback={<p className="tabular-meta text-meta text-muted">Loading…</p>}>
        <Grid />
      </Suspense>
    </div>
  );
}
