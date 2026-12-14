import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";

/**
 * Portfolio content: case studies with a publishing workflow, a revision history and media.
 *
 * Placement rule. A scalar that a list, a filter or the SEO code uses, or that needs a database
 * constraint, is a typed column. The long-form body of the detail page is `content` (JSON). The
 * mapping from data/portfolio.ts is in docs/backend/AUDIT.md, "Content mapping".
 *
 * No column holds HTML. `content` is plain text in a typed structure, and React renders it as text.
 * Like every schema file, this one imports only drizzle-orm and its siblings.
 */

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

export const contentStatus = pgEnum("content_status", ["draft", "published", "archived"]);
export const uploadStatus = pgEnum("upload_status", ["pending", "verified", "rejected"]);

/** The diagram drawn until a real capture exists. Constrained in the database by case_studies_visual_check. */
export const CASE_STUDY_VISUALS = ["storefront", "dashboard", "pipeline"] as const;
export type CaseStudyVisual = (typeof CASE_STUDY_VISUALS)[number];

export type CaseStudyMetric = { label: string; before: string | null; after: string };

/** The detail-page body. Plain text only. Every key is optional so a draft can start empty ('{}'). */
export type CaseStudyContent = {
  context?: string;
  architecture?: string;
  result?: string;
  metrics?: CaseStudyMetric[];
};

/** Largest accepted upload, in bytes (8 MiB). */
export const MAX_MEDIA_BYTES = 8_388_608;

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    r2Key: text("r2_key").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width"),
    height: integer("height"),
    alt: text("alt"),
    sha256Hex: char("sha256_hex", { length: 64 }),
    uploadStatus: uploadStatus("upload_status").notNull().default("pending"),
    // The author is kept as null if their account is deleted, rather than blocking the deletion.
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamptz("created_at").defaultNow().notNull(),
    updatedAt: timestamptz("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check("media_assets_byte_size_check", sql`${table.byteSize} > 0 and ${table.byteSize} <= 8388608`),
    check("media_assets_sha256_hex_check", sql`${table.sha256Hex} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const caseStudies = pgTable(
  "case_studies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    /** The one-line outcome shown on the index row (Project.outcome). */
    summary: text("summary").notNull(),
    clientName: text("client_name"),
    year: integer("year"),
    status: contentStatus("status").notNull().default("draft"),
    displayOrder: integer("display_order").notNull().default(0),
    techTags: text("tech_tags").array().notNull().default([]),
    /** Structured blocks, never raw HTML. */
    content: jsonb("content").$type<CaseStudyContent>().notNull().default({}),
    coverMediaId: uuid("cover_media_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    version: integer("version").notNull().default(1),
    publishedAt: timestamptz("published_at"),
    deletedAt: timestamptz("deleted_at"),
    // Fields the frontend renders that the spec's columns do not cover.
    domain: text("domain"),
    role: text("role"),
    /** A placeholder case study: shows a "Sample" tag and is left out of the JSON-LD. */
    isSample: boolean("is_sample").notNull().default(false),
    visual: text("visual").$type<CaseStudyVisual>().notNull(),
    liveUrl: text("live_url"),
    repoUrl: text("repo_url"),
    demoUrl: text("demo_url"),
    createdAt: timestamptz("created_at").defaultNow().notNull(),
    updatedAt: timestamptz("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check("case_studies_slug_check", sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check("case_studies_content_check", sql`jsonb_typeof(${table.content}) = 'object'`),
    check("case_studies_version_check", sql`${table.version} > 0`),
    check("case_studies_visual_check", sql`${table.visual} in ('storefront', 'dashboard', 'pipeline')`),
    // A published case study has a publication date.
    check("case_studies_published_at_check", sql`${table.status} <> 'published' or ${table.publishedAt} is not null`),
    // These render as links: only https, so a javascript: or data: URL can never be stored.
    check(
      "case_studies_urls_check",
      sql`(${table.liveUrl} is null or ${table.liveUrl} ~ '^https://[^[:space:]]+$')
        and (${table.repoUrl} is null or ${table.repoUrl} ~ '^https://[^[:space:]]+$')
        and (${table.demoUrl} is null or ${table.demoUrl} ~ '^https://[^[:space:]]+$')`,
    ),
    index("case_studies_published_order_idx")
      .on(table.displayOrder, table.id)
      .where(sql`${table.status} = 'published' and ${table.deletedAt} is null`),
    index("case_studies_tech_tags_gin_idx").using("gin", table.techTags),
  ],
);

export const caseStudyRevisions = pgTable(
  "case_study_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    caseStudyId: uuid("case_study_id")
      .notNull()
      .references(() => caseStudies.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    /** The whole case study as it was at this version. */
    snapshot: jsonb("snapshot").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamptz("created_at").defaultNow().notNull(),
  },
  (table) => [
    unique("case_study_revisions_case_study_version_unique").on(table.caseStudyId, table.version),
    check("case_study_revisions_snapshot_check", sql`jsonb_typeof(${table.snapshot}) = 'object'`),
  ],
);
