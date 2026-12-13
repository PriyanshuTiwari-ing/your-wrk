import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { inquiryStatus } from "@/server/db/schema/crm";
import { getLead } from "@/server/services/admin-leads";
import { requireAdminPage } from "@/server/security/auth-guard-page";
import { Uuid } from "@/server/validators/common";
import { LeadStatusForm } from "../../../../_components/LeadStatusForm";

const stamp = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;

function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 border-t border-hairline py-3 sm:grid-cols-[10rem_1fr] sm:gap-6">
      <dt className="tabular-meta text-meta text-muted">{name}</dt>
      <dd className="text-body text-ink">{children}</dd>
    </div>
  );
}

async function Lead({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const id = Uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const lead = await getLead(id.data);
  if (!lead) notFound();

  const utm = lead.utm && typeof lead.utm === "object" ? Object.entries(lead.utm as Record<string, unknown>) : [];
  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_20rem]">
      <dl>
        <Row name="Name">{lead.name}</Row>
        <Row name="Email">{lead.email}</Row>
        {lead.company ? <Row name="Company">{lead.company}</Row> : null}
        {lead.subject ? <Row name="Subject">{lead.subject}</Row> : null}
        <Row name="Project type">{lead.projectType}</Row>
        <Row name="Budget">{lead.budget}</Row>
        {lead.timeline ? <Row name="Timeline">{lead.timeline}</Row> : null}
        <Row name="Message">
          <span className="whitespace-pre-wrap">{lead.message}</span>
        </Row>
        <Row name="Source">
          {lead.source}
          {utm.length > 0 ? ` · ${utm.map(([key, value]) => `${key}=${String(value)}`).join(", ")}` : ""}
        </Row>
        <Row name="Received">{stamp(lead.createdAt)}</Row>
        <Row name="Updated">{stamp(lead.updatedAt)}</Row>
        <Row name="Emails">
          Confirmation to the visitor: {lead.clientEmailStatus}. Notification to you: {lead.founderEmailStatus}.
        </Row>
      </dl>
      <aside className="flex flex-col gap-4">
        <LeadStatusForm id={lead.id} version={lead.version} status={lead.status} statuses={inquiryStatus.enumValues} />
        <p className="tabular-meta text-meta text-muted">Version {lead.version}</p>
      </aside>
    </div>
  );
}

export default function LeadPage({ params }: PageProps<"/admin/leads/[id]">) {
  return (
    <div className="flex flex-col gap-8">
      <Link href="/admin/leads" className="tabular-meta w-fit text-meta text-muted hover:text-ink">
        ← All leads
      </Link>
      <h1 className="text-h2 font-display text-ink">Lead</h1>
      <Suspense fallback={<p className="tabular-meta text-meta text-muted">Loading…</p>}>
        <Lead params={params} />
      </Suspense>
    </div>
  );
}
