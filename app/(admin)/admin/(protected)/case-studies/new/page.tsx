import Link from "next/link";
import { Suspense } from "react";
import { requireAdminPage } from "@/server/security/auth-guard-page";
import { CASE_STUDY_VISUALS } from "@/shared/validators/case-study";
import { CaseStudyForm } from "../../../../_components/CaseStudyForm";

async function New() {
  await requireAdminPage();
  return <CaseStudyForm mode="create" visuals={CASE_STUDY_VISUALS} />;
}

export default function NewCaseStudyPage() {
  return (
    <div className="flex flex-col gap-8">
      <Link href="/admin/case-studies" className="tabular-meta w-fit text-meta text-muted hover:text-ink">
        ← All case studies
      </Link>
      <h1 className="text-h2 font-display text-ink">New case study</h1>
      <p className="text-body text-muted">It is saved as a draft. Publish it from its page.</p>
      <Suspense fallback={null}>
        <New />
      </Suspense>
    </div>
  );
}
