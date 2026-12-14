import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { encodeCursor } from "@/server/validators/common";
import type * as LeadsValidators from "@/server/validators/leads";

/**
 * The inputs of the admin leads feature, and source-level guards. The behaviour (paging 25 leads, the conflict
 * between two tabs, one audit row per change) was verified by hand on a real Postgres 16 under row-level security.
 */
Object.assign(process.env, dummyEnv);

let v: typeof LeadsValidators;
before(async () => {
  v = await import("@/server/validators/leads");
});

const ID = "0b7a1a8e-2f3c-4d5e-8f90-123456789abc";
const source = (path: string) => readFileSync(path, "utf8");
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("LeadListQuery", () => {
  it("defaults the limit to 20 and accepts a status and an opaque cursor", () => {
    assert.equal(v.LeadListQuery.parse({}).limit, 20);
    const cursor = { createdAt: "2026-12-12T21:29:16.113641Z", id: ID };
    const parsed = v.LeadListQuery.parse({ status: "new", cursor: encodeCursor(cursor), limit: "50" });
    assert.deepEqual(parsed.cursor, cursor);
    assert.equal(parsed.limit, 50);
  });

  it("rejects an unknown status, a bad cursor, a limit over 50 and unknown keys", () => {
    for (const bad of [{ status: "archived" }, { cursor: "not-a-cursor!" }, { limit: "51" }, { offset: "10" }, { page: "2" }]) {
      assert.equal(v.LeadListQuery.safeParse(bad).success, false, JSON.stringify(bad));
    }
  });
});

describe("LeadStatusUpdate", () => {
  it("coerces the form's version and checks the status", () => {
    const ok = v.LeadStatusUpdate.parse({ id: ID, expectedVersion: "3", status: "contacted" });
    assert.deepEqual(ok, { id: ID, expectedVersion: 3, status: "contacted" });
    for (const bad of [
      { id: "x", expectedVersion: 1, status: "new" },
      { id: ID, expectedVersion: 0, status: "new" },
      { id: ID, expectedVersion: 1, status: "deleted" },
      { id: ID, expectedVersion: 1, status: "new", note: "call back" },
    ]) {
      assert.equal(v.LeadStatusUpdate.safeParse(bad).success, false, JSON.stringify(bad));
    }
  });
});

describe("source guards", () => {
  it("the server action is a 'use server' file that validates its input and returns a result", () => {
    const actions = source("app/(admin)/admin/(protected)/leads/actions.ts");
    assert.match(actions, /^"use server";/);
    assert.match(actions, /LeadStatusUpdate\.safeParse/);
    assert.match(code(actions), /ok: false, error: toPublicError/);
  });

  it("the service audits the change with ids and the two statuses only, and offers no pagination by offset", () => {
    const service = code(source("server/services/admin-leads.ts"));
    assert.match(service, /metadata: \{ from: current\.status, to: change\.status \}/);
    assert.match(service, /actorType: "admin"/);
    assert.doesNotMatch(service, /offset/i);
    assert.doesNotMatch(code(source("server/db/queries/inquiries.ts")), /\.offset\(/);
  });

  it("the API route checks the admin itself and never caches", () => {
    const route = code(source("app/api/admin/leads/route.ts"));
    assert.match(route, /await requireAdmin\(\)/);
    assert.match(route, /"Cache-Control": "no-store"/);
    assert.match(route, /jsonError\(error\)/);
  });
});
