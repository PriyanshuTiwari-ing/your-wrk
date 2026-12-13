import Link from "next/link";
import { Suspense } from "react";
import { inquiryStatus } from "@/server/db/schema/crm";
import { listLeads } from "@/server/services/admin-leads";
import { requireAdminPage } from "@/server/security/auth-guard-page";
import { encodeCursor } from "@/server/validators/common";
import { LeadListQuery } from "@/server/validators/leads";

const filterClass = (active: boolean) =>
  `tabular-meta text-meta ${active ? "text-ink underline underline-offset-4" : "text-muted hover:text-ink"}`;

async function Leads({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const raw = await searchParams;
  // A bad status or cursor in the URL is ignored rather than shown as an error: the list starts again from the top.
  const parsed = LeadListQuery.safeParse({
    ...(typeof raw["status"] === "string" ? { status: raw["status"] } : {}),
    ...(typeof raw["cursor"] === "string" ? { cursor: raw["cursor"] } : {}),
  });
  const query = parsed.success ? parsed.data : LeadListQuery.parse({});
  const page = await listLeads(query);

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Filter by status" className="flex flex-wrap gap-x-4 gap-y-2">
        <Link href="/admin/leads" className={filterClass(query.status === undefined)}>
          all
        </Link>
        {inquiryStatus.enumValues.map((status) => (
          <Link key={status} href={{ pathname: "/admin/leads", query: { status } }} className={filterClass(query.status === status)}>
            {status}
          </Link>
        ))}
      </nav>

      {page.rows.length === 0 ? (
        <p className="text-body text-muted">No leads{query.status ? ` with status ${query.status}` : ""}.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] border-collapse text-left text-body">
            <caption className="sr-only">Leads, newest first</caption>
            <thead>
              <tr className="tabular-meta border-b border-strong text-meta text-muted">
                <th scope="col" className="py-2 pr-4 font-normal">Received (UTC)</th>
                <th scope="col" className="py-2 pr-4 font-normal">Name</th>
                <th scope="col" className="py-2 pr-4 font-normal">Email</th>
                <th scope="col" className="py-2 pr-4 font-normal">Budget</th>
                <th scope="col" className="py-2 font-normal">Status</th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((lead) => (
                <tr key={lead.id} className="border-b border-hairline">
                  <td className="tabular-meta py-3 pr-4 text-meta text-muted">{lead.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
                  <td className="py-3 pr-4">
                    <Link href={`/admin/leads/${lead.id}`} className="text-ink underline underline-offset-4">
                      {lead.name}
                    </Link>
                  </td>
                  <td className="py-3 pr-4 text-muted">{lead.email}</td>
                  <td className="tabular-meta py-3 pr-4 text-meta text-muted">{lead.budget}</td>
                  <td className="tabular-meta py-3 text-meta text-ink">{lead.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-6">
        {query.cursor ? (
          <Link
            href={{ pathname: "/admin/leads", query: query.status ? { status: query.status } : {} }}
            className="tabular-meta text-meta text-muted hover:text-ink"
          >
            ← First page
          </Link>
        ) : null}
        {page.nextCursor ? (
          <Link
            href={{
              pathname: "/admin/leads",
              query: { ...(query.status ? { status: query.status } : {}), cursor: encodeCursor(page.nextCursor) },
            }}
            className="tabular-meta text-meta text-ink underline underline-offset-4"
          >
            Next →
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export default function LeadsPage({ searchParams }: PageProps<"/admin/leads">) {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-h2 font-display text-ink">Leads</h1>
      <Suspense fallback={<p className="tabular-meta text-meta text-muted">Loading…</p>}>
        <Leads searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
