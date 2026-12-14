import { z } from "@/shared/zod";
import { httpsUrl, line, paragraph } from "./text";

/**
 * Editable case-study fields (docs/backend/AUDIT.md, "Content mapping"). `version`, `published_at`,
 * `deleted_at` and the timestamps are never input: the database and the service own them.
 * Unknown keys are rejected. Every string has a maximum. Text is plain: no HTML tags.
 */

/** Mirror the database enums and the `visual` check (a unit test keeps them equal). */
export const CONTENT_STATUSES = ["draft", "published", "archived"] as const;
export const CASE_STUDY_VISUALS = ["storefront", "dashboard", "pipeline"] as const;

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const Metric = z.strictObject({
  label: line(60),
  /** `null` when there is no "before" value (a first measurement). */
  before: line(40).nullable(),
  after: line(40),
});

/** The detail-page body: fixed keys, all optional so a draft can start empty. */
export const CaseStudyContent = z.strictObject({
  context: paragraph(1, 5000).optional(),
  architecture: paragraph(1, 5000).optional(),
  result: paragraph(1, 5000).optional(),
  metrics: z.array(Metric).max(8).optional(),
});

export const CaseStudyInput = z.strictObject({
  slug: z.string().min(1).max(80).regex(SLUG_PATTERN, "Use lower-case words joined by single hyphens."),
  title: line(160),
  /** The one-line outcome shown on the index row. */
  summary: line(300),
  visual: z.enum(CASE_STUDY_VISUALS),
  status: z.enum(CONTENT_STATUSES).optional(),
  clientName: line(120).nullable().optional(),
  year: z.number().int().min(1990).max(2100).nullable().optional(),
  domain: line(80).nullable().optional(),
  role: line(120).nullable().optional(),
  isSample: z.boolean().optional(),
  displayOrder: z.number().int().min(0).max(10_000).optional(),
  techTags: z.array(line(40)).max(20).optional(),
  content: CaseStudyContent.optional(),
  coverMediaId: z.uuid().nullable().optional(),
  liveUrl: httpsUrl.nullable().optional(),
  repoUrl: httpsUrl.nullable().optional(),
  demoUrl: httpsUrl.nullable().optional(),
});
export type CaseStudyInput = z.infer<typeof CaseStudyInput>;

/**
 * An update changes any subset of the fields and must say which version it was based on; the service
 * rejects it with a conflict when the row has moved on (optimistic concurrency).
 */
export const CaseStudyUpdateInput = CaseStudyInput.partial().extend({
  expectedVersion: z.number().int().positive(),
});
export type CaseStudyUpdateInput = z.infer<typeof CaseStudyUpdateInput>;
