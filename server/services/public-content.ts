import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { getProject as bundledProject, projects as bundledProjects, type Project } from "@/data/seed-fallback";
import { getPublishedBySlug, listPublished } from "@/server/db/queries/case-studies";
import { withTx } from "@/server/db/tx";
import { CASE_STUDIES_TAG, caseStudyTag } from "@/server/cache-tags";
import { rowToProject } from "@/server/services/project-mapping";
import { Slug } from "@/server/validators/common";
import { logger } from "@/server/log/logger";

/**
 * What the public pages read. The database is the source; the bundled content (data/seed-fallback.ts, which
 * re-exports data/portfolio.ts) answers when the database cannot.
 *
 * Both reads are cached and tagged, so the CMS can invalidate them (`updateTag`) and a page is served from the cache
 * until it is. When the database is unreachable the bundled content is returned and cached only briefly, so the next
 * attempt is soon. That life is `revalidate: 60, expire: 300` and not the `seconds` profile: a cache that expires in
 * under five minutes is treated as dynamic and would take the page out of the static prerender, which is exactly
 * when the page has to stay static.
 */

const FALLBACK_LIFE = { stale: 30, revalidate: 60, expire: 300 } as const;

function warn(reason: unknown, what: string): void {
  // The error's name only: a driver message can carry a host name or a user.
  logger.warn({ what, errorName: reason instanceof Error ? reason.name : "error" }, "public_content: database unavailable; serving bundled content");
}

/** Published case studies in display order. Empty only if none is published. */
export async function getPublishedCaseStudies(): Promise<Project[]> {
  "use cache";
  cacheTag(CASE_STUDIES_TAG);
  try {
    const rows = await withTx({ role: "app_anon" }, (tx) => listPublished(tx));
    cacheLife("hours");
    return rows.map(rowToProject);
  } catch (error) {
    warn(error, "the case study list");
    cacheLife(FALLBACK_LIFE);
    return bundledProjects;
  }
}

async function loadCaseStudy(slug: string): Promise<Project | null> {
  "use cache";
  cacheTag(CASE_STUDIES_TAG, caseStudyTag(slug));
  try {
    const row = await withTx({ role: "app_anon" }, (tx) => getPublishedBySlug(tx, slug));
    cacheLife("hours");
    return row ? rowToProject(row) : null;
  } catch (error) {
    warn(error, "a case study");
    cacheLife(FALLBACK_LIFE);
    return bundledProject(slug);
  }
}

/**
 * One published case study, or null. The slug is lower-cased (the router matches case-insensitively) and checked
 * before anything is cached or queried: a malformed one is a 404 and never becomes a cache key.
 */
export async function getCaseStudyBySlug(slug: string): Promise<Project | null> {
  const wanted = slug.toLowerCase();
  if (!Slug.safeParse(wanted).success) notFound();
  return loadCaseStudy(wanted);
}
