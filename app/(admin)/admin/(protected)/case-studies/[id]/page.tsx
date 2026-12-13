import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getCaseStudy, listRevisions } from "@/server/services/admin-case-studies";
import { requireAdminPage } from "@/server/security/auth-guard-page";
import { Uuid } from "@/server/validators/common";
import { CASE_STUDY_VISUALS } from "@/shared/validators/case-study";
import { CaseStudyControls, RestoreButton } from "../../../../_components/CaseStudyControls";
import { CaseStudyForm, type CaseStudyFormValues } from "../../../../_components/CaseStudyForm";

const stamp = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const id = Uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const row = await getCaseStudy(id.data);
  if (!row) notFound();
  const revisions = await listRevisions(row.id);

  const values: CaseStudyFormValues = {
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    visual: row.visual,
    clientName: row.clientName ?? "",
    year: row.year === null ? "" : String(row.year),
    domain: row.domain ?? "",
    role: row.role ?? "",
    isSample: row.isSample,
    displayOrder: String(row.displayOrder),
    techTags: row.techTags.join(", "),
    context: row.content.context ?? "",
    architecture: row.content.architecture ?? "",
    result: row.content.result ?? "",
    metrics: (row.content.metrics ?? []).map((m) => ({ label: m.label, before: m.before ?? "", after: m.after })),
    liveUrl: row.liveUrl ?? "",
    repoUrl: row.repoUrl ?? "",
    demoUrl: row.demoUrl ?? "",
  };

  return (
    <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1fr_20rem]">
      {/* key: a new version remounts the form, so its fields show what was saved */}
      <CaseStudyForm key={row.version} mode="edit" id={row.id} version={row.version} values={values} visuals={CASE_STUDY_VISUALS} />
      <aside className="flex flex-col gap-8">
        <section className="flex flex-col gap-3">
          <h2 className="tabular-meta text-meta text-muted">
            Status: {row.status} · version {row.version}
          </h2>
          <CaseStudyControls id={row.id} version={row.version} status={row.status} />
          {row.status === "published" ? (
            <Link href={`/work/${row.slug}`} className="tabular-meta w-fit text-meta text-ink underline underline-offset-4">
              View the public page
            </Link>
          ) : null}
        </section>
        <section className="flex flex-col gap-3">
          <h2 className="tabular-meta text-meta text-muted">Revisions</h2>
          <ul className="flex flex-col">
            {revisions.map((revision) => (
              <li key={revision.version} className="flex flex-col gap-2 border-t border-hairline py-3">
                <span className="text-body text-ink">
                  v{revision.version}
                  {revision.version === row.version ? " (current)" : ""} · {revision.title}
                </span>
                <span className="tabular-meta text-meta text-muted">{stamp(revision.createdAt)}</span>
                {revision.version === row.version ? null : (
                  <RestoreButton id={row.id} version={row.version} toVersion={revision.version} />
                )}
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}

export default function CaseStudyEditPage({ params }: PageProps<"/admin/case-studies/[id]">) {
  return (
    <div className="flex flex-col gap-8">
      <Link href="/admin/case-studies" className="tabular-meta w-fit text-meta text-muted hover:text-ink">
        ← All case studies
      </Link>
      <h1 className="text-h2 font-display text-ink">Edit case study</h1>
      <Suspense fallback={<p className="tabular-meta text-meta text-muted">Loading…</p>}>
        <Editor params={params} />
      </Suspense>
    </div>
  );
}
