import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { PgDialect, getTableConfig, type PgColumn, type PgTable } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { projects } from "@/data/portfolio";
import {
  CASE_STUDY_VISUALS,
  MAX_MEDIA_BYTES,
  caseStudies,
  caseStudyRevisions,
  contentStatus,
  mediaAssets,
  uploadStatus,
} from "@/server/db/schema/content";
import { FIELD_MAP, fromRow, toRow, type CaseStudyRow } from "@/tests/unit/content-mapping";

const root = fileURLToPath(new URL("../../", import.meta.url));
const render = (sql: SQL) => new PgDialect().sqlToQuery(sql).sql.replace(/\s+/g, " ");
const columns = (table: PgTable) => Object.fromEntries(getTableConfig(table).columns.map((c) => [c.name, c])) as Record<string, PgColumn>;
const checks = (table: PgTable) => Object.fromEntries(getTableConfig(table).checks.map((c) => [c.name, render(c.value)]));
const column = (table: PgTable, name: string): PgColumn => {
  const found = columns(table)[name];
  assert.ok(found, `column ${name} is missing`);
  return found;
};

describe("enums", () => {
  it("content_status and upload_status have exactly the specified values", () => {
    assert.equal(contentStatus.enumName, "content_status");
    assert.deepEqual([...contentStatus.enumValues], ["draft", "published", "archived"]);
    assert.equal(uploadStatus.enumName, "upload_status");
    assert.deepEqual([...uploadStatus.enumValues], ["pending", "verified", "rejected"]);
  });
});

describe("media_assets", () => {
  const config = getTableConfig(mediaAssets);

  it("has the specified columns, types, nullability and defaults", () => {
    assert.equal(config.name, "media_assets");
    const expected: Array<[string, string, boolean]> = [
      ["id", "PgUUID", true],
      ["r2_key", "PgText", true],
      ["mime_type", "PgText", true],
      ["byte_size", "PgInteger", true],
      ["width", "PgInteger", false],
      ["height", "PgInteger", false],
      ["alt", "PgText", false],
      ["sha256_hex", "PgChar", false],
      ["upload_status", "PgEnumColumn", true],
      ["created_by", "PgText", false],
      ["created_at", "PgTimestamp", true],
      ["updated_at", "PgTimestamp", true],
    ];
    assert.deepEqual(Object.keys(columns(mediaAssets)), expected.map(([name]) => name));
    for (const [name, type, notNull] of expected) {
      assert.equal(column(mediaAssets, name).columnType, type, name);
      assert.equal(column(mediaAssets, name).notNull, notNull, name);
    }
    assert.equal(column(mediaAssets, "id").primary, true);
    assert.equal(column(mediaAssets, "id").hasDefault, true);
    assert.equal(column(mediaAssets, "r2_key").isUnique, true);
    assert.equal((column(mediaAssets, "sha256_hex") as unknown as { length: number }).length, 64);
    assert.equal(column(mediaAssets, "upload_status").default, "pending");
    for (const name of ["created_at", "updated_at"]) {
      assert.equal((column(mediaAssets, name) as unknown as { withTimezone: boolean }).withTimezone, true, name);
      assert.equal(column(mediaAssets, name).hasDefault, true, name);
    }
  });

  it("limits byte_size to 1..8 MiB and sha256_hex to 64 lower-case hex characters", () => {
    assert.equal(MAX_MEDIA_BYTES, 8_388_608);
    const rules = checks(mediaAssets);
    assert.match(rules["media_assets_byte_size_check"] ?? "", /> 0 and .*<= 8388608/);
    assert.match(rules["media_assets_sha256_hex_check"] ?? "", /~ '\^\[0-9a-f\]\{64\}\$'/);
  });

  it("references user(id), setting created_by to null when the author is deleted", () => {
    const fk = config.foreignKeys[0];
    assert.ok(fk);
    assert.equal(getTableConfig(fk.reference().foreignTable).name, "user");
    assert.equal(fk.onDelete, "set null");
  });
});

describe("case_studies", () => {
  const config = getTableConfig(caseStudies);

  it("has the specified columns, types, nullability and defaults", () => {
    assert.equal(config.name, "case_studies");
    const spec: Array<[string, string, boolean]> = [
      ["id", "PgUUID", true],
      ["slug", "PgText", true],
      ["title", "PgText", true],
      ["summary", "PgText", true],
      ["client_name", "PgText", false],
      ["year", "PgInteger", false],
      ["status", "PgEnumColumn", true],
      ["display_order", "PgInteger", true],
      ["tech_tags", "PgArray", true],
      ["content", "PgJsonb", true],
      ["cover_media_id", "PgUUID", false],
      ["version", "PgInteger", true],
      ["published_at", "PgTimestamp", false],
      ["deleted_at", "PgTimestamp", false],
      ["created_at", "PgTimestamp", true],
      ["updated_at", "PgTimestamp", true],
    ];
    for (const [name, type, notNull] of spec) {
      assert.equal(column(caseStudies, name).columnType, type, name);
      assert.equal(column(caseStudies, name).notNull, notNull, name);
    }
    assert.equal(column(caseStudies, "slug").isUnique, true);
    assert.equal(column(caseStudies, "status").default, "draft");
    assert.equal(column(caseStudies, "display_order").default, 0);
    assert.equal(column(caseStudies, "version").default, 1);
    assert.deepEqual(column(caseStudies, "tech_tags").default, []);
    assert.deepEqual(column(caseStudies, "content").default, {});
    assert.equal((column(caseStudies, "tech_tags") as unknown as { baseColumn: PgColumn }).baseColumn.columnType, "PgText");
    for (const name of ["published_at", "deleted_at", "created_at", "updated_at"]) {
      assert.equal((column(caseStudies, name) as unknown as { withTimezone: boolean }).withTimezone, true, name);
    }
  });

  it("adds the fields the frontend renders that the spec's columns do not cover", () => {
    for (const [name, type, notNull] of [
      ["domain", "PgText", false],
      ["role", "PgText", false],
      ["is_sample", "PgBoolean", true],
      ["visual", "PgText", true],
      ["live_url", "PgText", false],
      ["repo_url", "PgText", false],
      ["demo_url", "PgText", false],
    ] as const) {
      assert.equal(column(caseStudies, name).columnType, type, name);
      assert.equal(column(caseStudies, name).notNull, notNull, name);
    }
    assert.equal(column(caseStudies, "is_sample").default, false);
  });

  it("limits the slug to lower-case words joined by single hyphens", () => {
    assert.match(checks(caseStudies)["case_studies_slug_check"] ?? "", /~ '\^\[a-z0-9\]\+\(-\[a-z0-9\]\+\)\*\$'/);
  });

  it("keeps content an object, version positive, visual one of three, and a published row dated", () => {
    const rules = checks(caseStudies);
    assert.match(rules["case_studies_content_check"] ?? "", /jsonb_typeof\(.*content.*\) = 'object'/);
    assert.match(rules["case_studies_version_check"] ?? "", /> 0/);
    const visual = rules["case_studies_visual_check"] ?? "";
    for (const value of CASE_STUDY_VISUALS) assert.ok(visual.includes(`'${value}'`), visual);
    assert.match(rules["case_studies_published_at_check"] ?? "", /status.* <> 'published' or .*published_at.* is not null/);
  });

  it("accepts only https links", () => {
    const rule = checks(caseStudies)["case_studies_urls_check"] ?? "";
    for (const name of ["live_url", "repo_url", "demo_url"]) {
      assert.ok(rule.includes(`"${name}" is null or`) && rule.includes(`"${name}" ~ '^https://[^[:space:]]+$'`), name);
    }
  });

  it("has the partial listing index and the GIN tag index", () => {
    const published = config.indexes.find(({ config: index }) => index.name === "case_studies_published_order_idx");
    assert.ok(published);
    assert.deepEqual(published.config.columns.map((c) => ("name" in c ? c.name : "?")), ["display_order", "id"]);
    assert.ok(published.config.where);
    assert.match(render(published.config.where), /"status" = 'published' and .*"deleted_at" is null/);

    const tags = config.indexes.find(({ config: index }) => index.name === "case_studies_tech_tags_gin_idx");
    assert.ok(tags);
    assert.equal(tags.config.method, "gin");
    assert.deepEqual(tags.config.columns.map((c) => ("name" in c ? c.name : "?")), ["tech_tags"]);
  });

  it("sets cover_media_id to null when the media is deleted", () => {
    const fk = config.foreignKeys.find((key) => key.reference().columns.some((c) => c.name === "cover_media_id"));
    assert.ok(fk);
    assert.equal(getTableConfig(fk.reference().foreignTable).name, "media_assets");
    assert.equal(fk.onDelete, "set null");
  });
});

describe("case_study_revisions", () => {
  const config = getTableConfig(caseStudyRevisions);

  it("has the specified columns", () => {
    assert.equal(config.name, "case_study_revisions");
    for (const [name, type, notNull] of [
      ["id", "PgUUID", true],
      ["case_study_id", "PgUUID", true],
      ["version", "PgInteger", true],
      ["snapshot", "PgJsonb", true],
      ["created_by", "PgText", false],
      ["created_at", "PgTimestamp", true],
    ] as const) {
      assert.equal(column(caseStudyRevisions, name).columnType, type, name);
      assert.equal(column(caseStudyRevisions, name).notNull, notNull, name);
    }
    assert.match(checks(caseStudyRevisions)["case_study_revisions_snapshot_check"] ?? "", /jsonb_typeof\(.*snapshot.*\) = 'object'/);
  });

  it("is unique per (case_study_id, version)", () => {
    const unique = config.uniqueConstraints.find(({ columns: cols }) => cols.length === 2);
    assert.ok(unique);
    assert.deepEqual(unique.columns.map((c) => c.name), ["case_study_id", "version"]);
  });

  it("is deleted with its case study, and keeps the row when the author is deleted", () => {
    const owner = config.foreignKeys.find((key) => key.reference().columns.some((c) => c.name === "case_study_id"));
    assert.equal(owner?.onDelete, "cascade");
    const author = config.foreignKeys.find((key) => key.reference().columns.some((c) => c.name === "created_by"));
    assert.equal(getTableConfig(author?.reference().foreignTable as PgTable).name, "user");
    assert.equal(author?.onDelete, "set null");
  });
});

describe("no HTML is stored", () => {
  it("has no column named for HTML, and only content and snapshot hold JSON", () => {
    for (const table of [mediaAssets, caseStudies, caseStudyRevisions]) {
      for (const c of getTableConfig(table).columns) {
        assert.ok(!/html/i.test(c.name), `${getTableConfig(table).name}.${c.name}`);
        if (c.columnType === "PgJsonb") assert.ok(["content", "snapshot"].includes(c.name), c.name);
      }
    }
  });
});

describe("the mapping from data/portfolio.ts (docs/backend/AUDIT.md, Content mapping)", () => {
  it("covers every field a Project has, and nothing a Project lacks", () => {
    assert.deepEqual(Object.keys(FIELD_MAP).sort(), Object.keys(projects[0] ?? {}).sort());
    for (const project of projects) assert.deepEqual(Object.keys(project).sort(), Object.keys(FIELD_MAP).sort(), project.slug);
  });

  it("points every field at a column that exists, or a key of content that is written", () => {
    const first = projects[0];
    assert.ok(first);
    const names = new Set(Object.keys(caseStudies));
    const written = Object.keys(toRow(first, 0, new Date()).content ?? {});
    for (const [field, target] of Object.entries(FIELD_MAP)) {
      for (const part of target.split(/,\s*/)) {
        const path = part.replace(/ \(.*\)$/, "");
        if (path.startsWith("content.")) assert.ok(written.includes(path.slice(8)), `${field} -> ${path}`);
        else assert.ok(names.has(path), `${field} -> ${path} is not a column`);
      }
    }
  });

  const asRow = (project: (typeof projects)[number], order: number): CaseStudyRow => ({
    id: "00000000-0000-4000-8000-000000000000",
    version: 1,
    deletedAt: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...toRow(project, order, new Date(0)),
  }) as CaseStudyRow;

  it("round-trips every project without losing anything", () => {
    projects.forEach((project, order) => {
      assert.deepEqual(fromRow(asRow(project, order)), project, project.slug);
    });
  });

  it("produces rows the database constraints accept, checked against the constraint text itself", () => {
    const rules = checks(caseStudies);
    const pattern = (rule: string | undefined, after: string) => {
      const found = new RegExp(`${after} '([^']+)'`).exec(rule ?? "");
      assert.ok(found?.[1], `no pattern in ${rule ?? "(missing)"}`);
      // POSIX [[:space:]] is spelled \s in JavaScript; the rest of these patterns is identical.
      return new RegExp(found[1].replaceAll("[[:space:]]", "\\s"));
    };
    const slug = pattern(rules["case_studies_slug_check"], "~");
    const https = pattern(rules["case_studies_urls_check"], '"live_url" ~');

    projects.forEach((project, order) => {
      const row = asRow(project, order);
      assert.match(row.slug, slug);
      assert.ok(Number.isInteger(row.year));
      assert.ok((CASE_STUDY_VISUALS as readonly string[]).includes(row.visual));
      assert.equal(row.status === "published" && row.publishedAt === null, false);
      for (const url of [row.liveUrl, row.repoUrl, row.demoUrl]) assert.ok(url === null || https.test(url), String(url));
    });
  });

  it("rejects, in the same way the database does, what would be unsafe", () => {
    const https = /^https:\/\/\S+$/;
    for (const bad of ["javascript:alert(1)", "http://example.com", "https://a b", "//evil.example"]) assert.ok(!https.test(bad), bad);
    const first = projects[0];
    assert.ok(first);
    assert.throws(() => toRow({ ...first, year: "2024-2026" }, 0, new Date()), /whole number/);
    assert.throws(() => toRow({ ...first, cover: { src: "/a.webp", alt: "x" } }, 0, new Date()), /media_assets row/);
  });
});

describe("the migration that creates them (drizzle/0001_content_tables.sql)", () => {
  const journal = JSON.parse(readFileSync(`${root}drizzle/meta/_journal.json`, "utf8")) as { entries: Array<{ tag: string }> };
  const sql = readFileSync(`${root}drizzle/0001_content_tables.sql`, "utf8");
  const statements = sql.split("--> statement-breakpoint").map((statement) => statement.trim()).filter(Boolean);

  it("comes after the auth tables", () => {
    assert.equal(journal.entries[1]?.tag, "0001_content_tables");
  });

  it("creates only two enums, three tables, their foreign keys and two indexes, and touches no auth table", () => {
    const kinds = { types: [] as string[], tables: [] as string[], foreignKeys: 0, indexes: 0 };
    for (const statement of statements) {
      const type = /^CREATE TYPE "public"\."(\w+)" AS ENUM/.exec(statement);
      const table = /^CREATE TABLE "(\w+)"/.exec(statement);
      if (type?.[1]) kinds.types.push(type[1]);
      else if (table?.[1]) kinds.tables.push(table[1]);
      else if (/^ALTER TABLE "(case_studies|case_study_revisions|media_assets)" ADD CONSTRAINT "\w+" FOREIGN KEY .+;$/.test(statement)) kinds.foreignKeys++;
      else if (/^CREATE INDEX "\w+" ON "case_studies" USING (btree|gin) /.test(statement)) kinds.indexes++;
      else assert.fail(`unexpected statement: ${statement.slice(0, 90)}`);
    }
    assert.deepEqual(kinds.types.sort(), ["content_status", "upload_status"]);
    assert.deepEqual(kinds.tables.sort(), ["case_studies", "case_study_revisions", "media_assets"]);
    assert.equal(kinds.foreignKeys, 4);
    assert.equal(kinds.indexes, 2);
  });

  it("uses only timestamptz and never drops, truncates or rewrites data", () => {
    assert.ok(!/timestamp(?! with time zone)/i.test(sql));
    assert.ok(!/\bDROP\b/i.test(sql));
    for (const statement of statements) assert.ok(!/^(TRUNCATE|DELETE|UPDATE|INSERT)\b/i.test(statement), statement.slice(0, 60));
  });

  it("contains the partial index, the GIN index and the array and JSON defaults", () => {
    assert.match(sql, /CREATE INDEX "case_studies_published_order_idx" ON "case_studies" USING btree \("display_order","id"\) WHERE .*'published'.*"deleted_at" is null;/);
    assert.match(sql, /CREATE INDEX "case_studies_tech_tags_gin_idx" ON "case_studies" USING gin \("tech_tags"\);/);
    assert.match(sql, /"tech_tags" text\[\] DEFAULT '\{\}' NOT NULL/);
    assert.match(sql, /"content" jsonb DEFAULT '\{\}'::jsonb NOT NULL/);
    assert.match(sql, /"sha256_hex" char\(64\)/);
  });
});
