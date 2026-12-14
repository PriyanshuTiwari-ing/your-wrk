import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import * as fallback from "../../data/seed-fallback";
import { projects } from "../../data/portfolio";
import { toRow } from "./content-mapping";

describe("seed", () => {
  it("the runtime fallback re-exports data/portfolio.ts and does not copy it", () => {
    assert.equal(fallback.projects, projects);
    assert.doesNotMatch(readFileSync("data/seed-fallback.ts", "utf8"), /slug:/);
  });

  it("maps every project to a published row in list order, with unique slugs", () => {
    const at = new Date("2026-01-01T00:00:00Z");
    const rows = projects.map((project, order) => toRow(project, order, at));
    assert.deepEqual(rows.map((r) => r.displayOrder), projects.map((_, i) => i));
    assert.ok(rows.every((r) => r.status === "published" && r.publishedAt === at));
    assert.equal(new Set(rows.map((r) => r.slug)).size, rows.length);
  });

  it("the seed script is idempotent, owner-only and seeds no users", () => {
    const source = readFileSync("scripts/db-seed.ts", "utf8");
    assert.match(source, /onConflictDoNothing\(\{ target: caseStudies\.slug \}\)/);
    assert.doesNotMatch(source, /onConflictDoUpdate|\.update\(|\.delete\(/);
    assert.doesNotMatch(source, /schema\/auth|\buser\b.*insert|DATABASE_URL\b(?!_MIGRATE)/);
  });
});
