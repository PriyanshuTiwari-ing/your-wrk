import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { BUDGET_BANDS, InquiryInput } from "@/shared/validators/inquiry";
import { CASE_STUDY_VISUALS, CONTENT_STATUSES, CaseStudyInput, CaseStudyUpdateInput } from "@/shared/validators/case-study";
import { Cursor, CursorToken, IdempotencyKey, PageLimit, Slug, Uuid, encodeCursor } from "@/server/validators/common";
import { budgetBand } from "../../server/db/schema/crm";
import { contentStatus } from "../../server/db/schema/content";
import { CASE_STUDY_VISUALS as DB_VISUALS } from "../../server/db/schema/content";
import { projects } from "../../data/portfolio";
import { toRow } from "./content-mapping";

const ID = "0b7a1a8e-2f3c-4d5e-8f90-123456789abc";
const valid = {
  name: "  Ada Lovelace ",
  email: " Ada@Example.COM ",
  projectType: "Web app",
  budget: "15k_50k" as const,
  message: "We need a fast marketing site and a small admin.",
  startedAt: 1_700_000_000_000,
  turnstileToken: "x".repeat(20),
};

describe("InquiryInput", () => {
  it("rejects an empty object", () => { assert.equal(InquiryInput.safeParse({}).success, false); });

  it("accepts a valid inquiry, trims and lower-cases the email", () => {
    const parsed = InquiryInput.parse(valid);
    assert.equal(parsed.name, "Ada Lovelace");
    assert.equal(parsed.email, "ada@example.com");
  });

  it("turns blank optional fields into undefined", () => {
    const parsed = InquiryInput.parse({ ...valid, company: "  ", timeline: "" });
    assert.equal(parsed.company, undefined);
    assert.equal(parsed.timeline, undefined);
  });

  it("rejects unknown keys, also inside utm", () => {
    assert.equal(InquiryInput.safeParse({ ...valid, admin: true }).success, false);
    assert.equal(InquiryInput.safeParse({ ...valid, utm: { utm_source: "a", ref: "b" } }).success, false);
    assert.equal(InquiryInput.safeParse({ ...valid, utm: { utm_source: "a" } }).success, true);
  });

  it("enforces the limits", () => {
    const bad = (patch: object) => InquiryInput.safeParse({ ...valid, ...patch }).success;
    assert.equal(bad({ name: "n".repeat(121) }), false);
    assert.equal(bad({ name: "Ada\r\nBcc: x@y.z" }), false);
    assert.equal(bad({ email: `${"a".repeat(250)}@x.co` }), false);
    assert.equal(bad({ message: "too short" }), false);
    assert.equal(bad({ message: "m".repeat(5001) }), false);
    assert.equal(bad({ budget: "lots" }), false);
    assert.equal(bad({ website: "http://spam" }), false);
    assert.equal(bad({ website: "" }), true);
    assert.equal(bad({ startedAt: 0 }), false);
    assert.equal(bad({ startedAt: 1.5 }), false);
    assert.equal(bad({ turnstileToken: "short" }), false);
    assert.equal(bad({ utm: { utm_source: "u".repeat(101) } }), false);
    assert.equal(bad({ message: "Please <script>alert(1)</script> build it" }), false);
  });
});

describe("enums mirror the database", () => {
  it("budget bands, content statuses and visuals", () => {
    assert.deepEqual([...BUDGET_BANDS], [...budgetBand.enumValues]);
    assert.deepEqual([...CONTENT_STATUSES], [...contentStatus.enumValues]);
    assert.deepEqual([...CASE_STUDY_VISUALS], [...DB_VISUALS]);
  });
});

describe("CaseStudyInput", () => {
  it("accepts every current project as mapped for the seed", () => {
    projects.forEach((project, order) => {
      const row = toRow(project, order, new Date());
      const rest = Object.fromEntries(Object.entries(row).filter(([key]) => key !== "publishedAt"));
      const result = CaseStudyInput.safeParse(rest);
      assert.equal(result.success, true, `${project.slug}: ${result.success ? "" : result.error.message}`);
    });
  });

  it("rejects unknown keys, bad slugs and non-https links", () => {
    const base = { slug: "a-b", title: "t", summary: "s", visual: "pipeline" as const };
    assert.equal(CaseStudyInput.safeParse(base).success, true);
    assert.equal(CaseStudyInput.safeParse({ ...base, version: 3 }).success, false);
    assert.equal(CaseStudyInput.safeParse({ ...base, slug: "A_b" }).success, false);
    assert.equal(CaseStudyInput.safeParse({ ...base, liveUrl: "javascript:alert(1)" }).success, false);
    assert.equal(CaseStudyInput.safeParse({ ...base, liveUrl: "http://x.test" }).success, false);
    assert.equal(CaseStudyInput.safeParse({ ...base, content: { html: "<b>x</b>" } }).success, false);
    assert.equal(CaseStudyInput.safeParse({ ...base, content: { context: "<img src=x onerror=y>" } }).success, false);
    assert.equal(CaseStudyInput.safeParse({ ...base, content: { metrics: [{ label: "t", before: null, after: "<1h" }] } }).success, true);
  });

  it("an update needs a positive expectedVersion, allows a subset, and is still strict", () => {
    assert.equal(CaseStudyUpdateInput.safeParse({ title: "x" }).success, false);
    assert.equal(CaseStudyUpdateInput.safeParse({ title: "x", expectedVersion: 0 }).success, false);
    assert.equal(CaseStudyUpdateInput.safeParse({ title: "x", expectedVersion: 2 }).success, true);
    assert.equal(CaseStudyUpdateInput.safeParse({ title: "x", expectedVersion: 2, id: ID }).success, false);
  });
});

describe("common validators", () => {
  it("Uuid, Slug", () => {
    assert.equal(Uuid.safeParse(ID).success, true);
    assert.equal(Uuid.safeParse("nope").success, false);
    assert.equal(Slug.safeParse("editorial-storefront").success, true);
    assert.equal(Slug.safeParse("Editorial").success, false);
    assert.equal(Slug.safeParse("a".repeat(81)).success, false);
  });

  it("Cursor is strict and CursorToken round-trips base64url JSON", () => {
    const cursor = { createdAt: "2026-12-12T21:29:16.113641Z", id: ID };
    assert.equal(Cursor.safeParse({ ...cursor, extra: 1 }).success, false);
    assert.deepEqual(CursorToken.parse(encodeCursor(cursor)), cursor);
    for (const bad of ["", "not base64 !", Buffer.from("{}").toString("base64url"), "a".repeat(513)]) {
      assert.equal(CursorToken.safeParse(bad).success, false);
    }
  });

  it("PageLimit is 1..50 with default 20", () => {
    assert.equal(PageLimit.parse(undefined), 20);
    assert.equal(PageLimit.parse("50"), 50);
    assert.equal(PageLimit.safeParse(51).success, false);
    assert.equal(PageLimit.safeParse(0).success, false);
  });

  it("IdempotencyKey takes a uuid v4 or a 16..64 character token", () => {
    assert.equal(IdempotencyKey.safeParse(crypto.randomUUID()).success, true);
    assert.equal(IdempotencyKey.safeParse("abcDEF_-0123456789").success, true);
    assert.equal(IdempotencyKey.safeParse("short").success, false);
    assert.equal(IdempotencyKey.safeParse("a".repeat(65)).success, false);
    assert.equal(IdempotencyKey.safeParse("has space in it!!!").success, false);
  });
});

describe("shared/**", () => {
  it("imports nothing server-only and takes zod through @/shared/zod", () => {
    for (const file of readdirSync("shared/validators")) {
      const source = readFileSync(`shared/validators/${file}`, "utf8");
      assert.doesNotMatch(source, /server-only|@\/server|from "zod"/, file);
    }
  });
});
