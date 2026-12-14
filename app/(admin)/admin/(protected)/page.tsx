import { Suspense } from "react";
import { dashboardCounts, type DashboardCounts } from "@/server/db/queries/dashboard";
import { adminTx } from "@/server/security/auth-guard";
import { requireAdminPage } from "@/server/security/auth-guard-page";

const TILES: { key: keyof DashboardCounts; label: string; note: string }[] = [
  { key: "newLeadsThisWeek", label: "New leads this week", note: "Inquiries with status new, last 7 days" },
  { key: "publishedCaseStudies", label: "Published case studies", note: "Live on the site" },
  { key: "outboxPending", label: "Emails waiting", note: "Outbox events pending" },
  { key: "outboxDead", label: "Emails failed for good", note: "Outbox events dead: needs a look" },
];

async function Counts() {
  await requireAdminPage();
  const counts = await adminTx((tx) => dashboardCounts(tx));
  return (
    <dl className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {TILES.map((tile) => (
        <div
          key={tile.key}
          className={`flex flex-col gap-2 border-t pt-4 ${tile.key === "outboxDead" && counts[tile.key] > 0 ? "border-accent" : "border-hairline"}`}
        >
          <dt className="tabular-meta text-meta text-muted">{tile.label}</dt>
          <dd className="text-display font-display text-ink">{counts[tile.key]}</dd>
          <dd className="tabular-meta text-meta text-muted">{tile.note}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function AdminDashboardPage() {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-h2 font-display text-ink">Dashboard</h1>
      <Suspense fallback={<p className="tabular-meta text-meta text-muted">Loading…</p>}>
        <Counts />
      </Suspense>
    </div>
  );
}
