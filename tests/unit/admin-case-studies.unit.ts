import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import { RESTORED_FIELDS, isUniqueViolation, snapshotOf } from "@/server/services/case-study-snapshot";
import { CaseStudyInput } from "@/shared/validators/case-study";
import { CASE_STUDIES_TAG, caseStudyTag } from "@/server/cache-tags";
import { projects } from "../../data/portfolio";
import { toRow } from "./content-mapping";
import type { CaseStudy } from "@/server/db/queries/case-studies";

/**
 * Pure parts of the case-study CMS and source guards. The behaviour (OCC between two tabs, slug conflicts, rollback
 * as a new version, audit rows, soft delete) was verified by hand on a real Postgres 16 under row-level security.
 */
const read = (path: string) => readFileSync(path, "utf8");
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const row = (): CaseStudy => ({
  ...toRow(projects[0] as (typeof projects)[number], 0, new Date("2026-01-01T00:00:00Z")),
  id: "0b7a1a8e-2f3c-4d5e-8f90-123456789abc",
  version: 4,
  deletedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
}) as CaseStudy;

describe("snapshots", () => {
  it("hold the editable fields, the status, the publish date and the version, and parse as a case study", () => {
    const snapshot = snapshotOf(row());
    for (const field of RESTORED_FIELDS) assert.ok(field in snapshot, field);
    assert.equal(snapshot["status"], "published");
    assert.equal(snapshot["publishedAt"], "2026-01-01T00:00:00.000Z");
    assert.equal(snapshot["version"], 4);
    assert.equal(CaseStudyInput.safeParse(Object.fromEntries(RESTORED_FIELDS.map((f) => [f, snapshot[f]]))).success, true);
    assert.doesNotThrow(() => JSON.stringify(snapshot));
  });
});

describe("isUniqueViolation", () => {
  it("finds code 23505 on the error or anywhere along its causes", () => {
    assert.equal(isUniqueViolation({ code: "23505" }), true);
    assert.equal(isUniqueViolation(new Error("wrapped", { cause: Object.assign(new Error("pg"), { code: "23505" }) })), true);
    assert.equal(isUniqueViolation({ code: "23503" }), false);
    assert.equal(isUniqueViolation(new Error("plain")), false);
    assert.equal(isUniqueViolation(null), false);
  });
});

describe("cache tags", () => {
  it("are the list tag and one tag per slug", () => {
    assert.equal(CASE_STUDIES_TAG, "case-studies");
    assert.equal(caseStudyTag("my-study"), "case-study:my-study");
  });
});

describe("source guards", () => {
  const actions = read("app/(admin)/admin/(protected)/case-studies/actions.ts");

  it("the actions validate with Zod, invalidate both tags and the old slug, and never use a one-argument revalidateTag", () => {
    assert.match(actions, /^"use server";/);
    assert.match(actions, /updateTag\(CASE_STUDIES_TAG\)/);
    assert.match(actions, /updateTag\(caseStudyTag\(change\.slug\)\)/);
    assert.match(actions, /change\.previousSlug\) updateTag\(caseStudyTag\(change\.previousSlug\)\)/);
    for (const file of ["app/(admin)/admin/(protected)/case-studies/actions.ts", "server/services/admin-case-studies.ts"]) {
      assert.doesNotMatch(code(read(file)), /revalidateTag\(/);
    }
    assert.equal((actions.match(/safeParse/g) ?? []).length >= 4, true);
  });

  it("every mutation writes the row, a revision and an audit entry in one adminTx", () => {
    const service = code(read("server/services/admin-case-studies.ts"));
    assert.match(service, /async function record[\s\S]*insertRevision[\s\S]*insertAudit/);
    assert.equal((service.match(/adminTx\(/g) ?? []).length >= 8, true);
    assert.match(service, /actorType: "admin"/);
  });

  it("the admin pages use no HTML input: no dangerouslySetInnerHTML and no rich-text editor", () => {
    const files = readdirSync("app/(admin)/_components").map((name) => read(`app/(admin)/_components/${name}`));
    for (const text of files) assert.doesNotMatch(text, /dangerouslySetInnerHTML|contentEditable|innerHTML/);
  });
});
