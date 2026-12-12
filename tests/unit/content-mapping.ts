/**
 * How a Project from data/portfolio.ts maps onto the content tables, and back. This is executable
 * documentation of docs/backend/AUDIT.md "Content mapping", and it proves the schema holds every
 * field the frontend renders. The seed script (step 1.12) is expected to follow the same mapping.
 *
 * Types only, with relative paths, so a plain Node script can import it as well as the unit tests.
 */
import type { Project } from "../../data/portfolio";
import type { caseStudies } from "../../server/db/schema/content";

export type CaseStudyInsert = typeof caseStudies.$inferInsert;
export type CaseStudyRow = typeof caseStudies.$inferSelect;

/** Every Project key, and where it lives. A Project field without an entry here fails the mapping test. */
export const FIELD_MAP = {
  slug: "slug",
  title: "title",
  domain: "domain",
  year: "year",
  outcome: "summary",
  client: "clientName",
  role: "role",
  sample: "isSample",
  context: "content.context",
  architecture: "content.architecture",
  result: "content.result",
  metrics: "content.metrics",
  tags: "techTags",
  links: "liveUrl, repoUrl, demoUrl",
  visual: "visual",
  cover: "coverMediaId (and media_assets.alt)",
} as const satisfies Record<keyof Project, string>;

/** Project -> row. `order` is the position in the list, which becomes display_order. */
export function toRow(project: Project, order: number, publishedAt: Date): CaseStudyInsert {
  const year = Number(project.year);
  if (!Number.isInteger(year)) throw new Error(`year ${project.year} of ${project.slug} is not a whole number`);
  if (project.cover) throw new Error(`${project.slug} has a cover: it needs a media_assets row first`);
  return {
    slug: project.slug,
    title: project.title,
    summary: project.outcome,
    clientName: project.client,
    year,
    status: "published",
    displayOrder: order,
    techTags: project.tags,
    content: {
      context: project.context,
      architecture: project.architecture,
      result: project.result,
      metrics: project.metrics,
    },
    coverMediaId: null,
    publishedAt,
    domain: project.domain,
    role: project.role,
    isSample: project.sample,
    visual: project.visual,
    liveUrl: project.links.live,
    repoUrl: project.links.repo,
    demoUrl: project.links.demo,
  };
}

/** Row -> Project, for a case study without a cover. */
export function fromRow(row: CaseStudyRow): Project {
  return {
    slug: row.slug,
    title: row.title,
    domain: row.domain ?? "",
    year: String(row.year),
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
