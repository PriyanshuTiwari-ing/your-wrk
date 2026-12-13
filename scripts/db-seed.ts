/**
 * Seeds the case studies from data/portfolio.ts. Run via `npm run db:seed`. Idempotent: a slug that
 * already exists is left exactly as it is (ON CONFLICT (slug) DO NOTHING), so a second run inserts nothing
 * and an edit made in the admin is never overwritten. Seeds no users and no admins.
 *
 * Connects as the owner (DATABASE_URL_MIGRATE, unpooled), then switches to app_admin inside the
 * transaction, so the insert goes through the same grants and row-level security as the admin app.
 * The owner created app_admin, so it holds ADMIN OPTION on it but not the right to SET ROLE to it
 * (PostgreSQL 16). The transaction grants itself that right, uses it, and revokes it again before it
 * commits, so no membership change outlives the run.
 * Uses the mapping in tests/unit/content-mapping.ts (docs/backend/AUDIT.md, "Content mapping").
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import pg from "pg";
import { projects } from "../data/portfolio";
import { caseStudies } from "../server/db/schema/content";
import { toRow } from "../tests/unit/content-mapping";
import { readOwnerUrl } from "./owner-url";

const { value, host } = readOwnerUrl("db:seed");

async function main(): Promise<void> {
  const publishedAt = new Date();
  const rows = projects.map((project, order) => toRow(project, order, publishedAt));

  const pool = new pg.Pool({ connectionString: value, max: 1 });
  try {
    const inserted = await drizzle(pool).transaction(async (tx) => {
      const owner = (await tx.execute<{ owner: string }>(sql`select current_user as owner`)).rows[0]?.owner;
      if (!owner) throw new Error("could not read the current database role");
      await tx.execute(sql`grant app_admin to ${sql.identifier(owner)} with set true`);
      await tx.execute(sql`select set_config('role', 'app_admin', true)`);
      const result = await tx
        .insert(caseStudies)
        .values(rows)
        .onConflictDoNothing({ target: caseStudies.slug })
        .returning({ slug: caseStudies.slug });
      await tx.execute(sql`reset role`);
      await tx.execute(sql`revoke set option for app_admin from ${sql.identifier(owner)}`);
      return result;
    });
    for (const { slug } of inserted) console.log(`db:seed: inserted ${slug}`);
    console.log(`db:seed: host=${host} inserted ${inserted.length}, skipped ${rows.length - inserted.length}`);
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    console.error("db:seed: failed:", cause instanceof Error ? cause.message : "unknown error");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
