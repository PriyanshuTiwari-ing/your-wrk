import Link from "next/link";
import { Suspense } from "react";
import { listCaseStudies } from "@/server/services/admin-case-studies";
import { requireAdminPage } from "@/server/security/auth-guard-page";

const BADGE: Record<string, string> = {
  published: "border-accent text-ink",
  draft: "border-strong text-muted",
  archived: "border-hairline text-muted",
};

async function List() {
  await requireAdminPage();
  const rows = await listCaseStudies();
  if (rows.length === 0) return <p className="text-body text-muted">No case studies yet.</p>;
  return (
    <ul className="flex flex-col">
      {rows.map((row) => (
        <li key={row.id} className="grid grid-cols-[3rem_1fr_auto] items-center gap-4 border-b border-hairline py-3">
          <span className="tabular-meta text-meta text-muted">{row.displayOrder}</span>
          <Link href={`/admin/case-studies/${row.id}`} className="text-body text-ink underline underline-offset-4">
            {row.title}
            <span className="tabular-meta ml-3 text-meta text-muted">/{row.slug}</span>
          </Link>
          <span className={`tabular-meta rounded-control border px-2 py-1 text-meta ${BADGE[row.status] ?? BADGE["draft"]}`}>
            {row.status}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function CaseStudiesPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-h2 font-display text-ink">Case studies</h1>
        <Link href="/admin/case-studies/new" className="text-ui text-ink underline underline-offset-4">
          New case study
        </Link>
      </div>
      <Suspense fallback={<p className="tabular-meta text-meta text-muted">Loading…</p>}>
        <List />
      </Suspense>
    </div>
  );
}
