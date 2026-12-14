import "server-only";
import { and, count, eq, gte, isNull, sql } from "drizzle-orm";
import { caseStudies } from "../schema/content";
import { inquiries, outboxEvents } from "../schema/crm";
import type { Tx } from "@/server/db/tx";

/** Numbers for the admin dashboard. Read-only; runs as app_admin. */
export type DashboardCounts = {
  newLeadsThisWeek: number;
  publishedCaseStudies: number;
  outboxPending: number;
  outboxDead: number;
};

export async function dashboardCounts(tx: Tx): Promise<DashboardCounts> {
  const [leads, published, pending, dead] = await Promise.all([
    tx
      .select({ n: count() })
      .from(inquiries)
      .where(and(eq(inquiries.status, "new"), gte(inquiries.createdAt, sql`now() - interval '7 days'`))),
    tx
      .select({ n: count() })
      .from(caseStudies)
      .where(and(eq(caseStudies.status, "published"), isNull(caseStudies.deletedAt))),
    tx.select({ n: count() }).from(outboxEvents).where(eq(outboxEvents.status, "pending")),
    tx.select({ n: count() }).from(outboxEvents).where(eq(outboxEvents.status, "dead")),
  ]);
  return {
    newLeadsThisWeek: leads[0]?.n ?? 0,
    publishedCaseStudies: published[0]?.n ?? 0,
    outboxPending: pending[0]?.n ?? 0,
    outboxDead: dead[0]?.n ?? 0,
  };
}
