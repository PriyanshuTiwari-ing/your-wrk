import type { Project } from "@/data/portfolio";
import type { CaseStudy } from "@/server/db/queries/case-studies";

/**
 * A case-study row as the public components consume it: exactly the `Project` type of data/portfolio.ts. The
 * inverse of the seed's mapping (docs/backend/AUDIT.md, "Content mapping"), so a seeded database renders the same
 * markup as the bundled data. Columns the page has no use for (version, dates, status) are left out.
 */
export function rowToProject(row: CaseStudy): Project {
  return {
    slug: row.slug,
    title: row.title,
    domain: row.domain ?? "",
    year: row.year === null ? "" : String(row.year),
    outcome: row.summary,
    client: row.clientName ?? "",
    role: row.role ?? "",
    sample: row.isSample,
    context: row.content.context ?? "",
    architecture: row.content.architecture ?? "",
    result: row.content.result ?? "",
    metrics: row.content.metrics ?? [],
    tags: row.techTags,
    links: { live: row.liveUrl, repo: row.repoUrl, demo: row.demoUrl },
    visual: row.visual,
    cover: null,
  };
}
