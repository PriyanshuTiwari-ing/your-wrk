import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { before, beforeEach, describe, it } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { AppError } from "@/server/errors";
import { fake, resetFake } from "@/tests/unit/mock-neon";
import { clampLimit, parseCursor } from "@/server/db/queries/keyset";
import type * as TxModule from "@/server/db/tx";

/**
 * The query modules on the recording fake of the Neon pool: the SQL they send, and the checks that
 * run before any SQL. Behaviour under real roles and row-level security was verified by hand on Postgres.
 */
Object.assign(process.env, dummyEnv, {
  DATABASE_URL_MIGRATE: "postgres://savriol_owner:migrate-only@127.0.0.1:5432/savriol",
});

let tx: typeof TxModule;
before(async () => {
  tx = await import("@/server/db/tx");
});
beforeEach(() => {
  resetFake();
});

const norm = (text: string) => text.replace(/\s+/g, " ").trim();
const sqlSent = () => fake.queries.map((q) => norm(q.text)).filter((t) => !/^(select set_config|begin|commit|rollback)/i.test(t));
const ID = "0b7a1a8e-2f3c-4d5e-8f90-123456789abc";

describe("cursor and limit validation", () => {
  it("accepts a uuid and an ISO UTC timestamp with up to six fraction digits", () => {
    const cursor = parseCursor({ createdAt: "2026-12-12T21:29:16.113641Z", id: ID.toUpperCase() });
    assert.deepEqual(cursor, { createdAt: "2026-12-12T21:29:16.113641Z", id: ID });
    assert.equal(parseCursor(null), null);
  });

  it("rejects anything else with VALIDATION", () => {
    for (const bad of [
      { createdAt: "yesterday", id: ID },
      { createdAt: "2026-12-12T21:29:16Z", id: "1; drop table inquiries" },
      { createdAt: "2026-13-45T99:99:99Z", id: ID },
      { createdAt: "2026-12-12T21:29:16+02:00", id: ID },
    ]) {
      assert.throws(() => parseCursor(bad), (e) => e instanceof AppError && e.code === "VALIDATION");
    }
  });

  it("clamps the limit to 1..50 and defaults a missing or non-finite one", () => {
    assert.equal(clampLimit(1000), 50);
    assert.equal(clampLimit(0), 1);
    assert.equal(clampLimit(-5), 1);
    assert.equal(clampLimit(7.9), 7);
    assert.equal(clampLimit(undefined), 20);
    assert.equal(clampLimit(Number.NaN), 20);
  });
});

describe("query SQL", () => {
  it("inquiries.insertNew sends no RETURNING", async () => {
    const { insertNew } = await import("@/server/db/queries/inquiries");
    await tx.withTx({ role: "app_anon" }, (t) =>
      insertNew(t, { id: ID, name: "n", email: "e@x.test", projectType: "p", budget: "undisclosed", message: "m" }),
    );
    const [statement] = sqlSent();
    assert.match(statement ?? "", /^insert into "inquiries"/);
    assert.doesNotMatch(statement ?? "", /returning/i);
  });

  it("outbox.enqueue and audit.insertAudit send no RETURNING", async () => {
    const { enqueue } = await import("@/server/db/queries/outbox");
    const { insertAudit } = await import("@/server/db/queries/audit");
    await tx.withTx({ role: "app_anon" }, async (t) => {
      await enqueue(t, { eventType: "inquiry.created", aggregateId: ID, payload: {} });
      await insertAudit(t, { actorType: "anonymous", action: "inquiry.create" });
    });
    const statements = sqlSent();
    assert.equal(statements.length, 2);
    for (const s of statements) assert.doesNotMatch(s, /returning/i);
  });

  it("outbox.claimBatch locks with skip locked, then marks the rows processing", async () => {
    const { claimBatch } = await import("@/server/db/queries/outbox");
    await tx.withTx({ role: "app_worker" }, (t) => claimBatch(t, 9999));
    const [select] = sqlSent();
    assert.match(select ?? "", /for update skip locked/);
    assert.match(select ?? "", /"status" = \$1/);
    assert.equal(fake.queries.find((q) => /for update/.test(q.text))?.values.includes(50), true);
  });

  it("inquiries.adminList rejects a bad cursor before any query", async () => {
    const { adminList } = await import("@/server/db/queries/inquiries");
    await assert.rejects(
      tx.withTx({ role: "app_admin" }, (t) => adminList(t, { cursor: { createdAt: "x", id: "y" } })),
      (e) => e instanceof AppError && e.code === "VALIDATION",
    );
    assert.equal(sqlSent().length, 0);
  });
});

describe("query modules", () => {
  it("take a Tx and never import the app database", () => {
    const dir = "server/db/queries";
    for (const file of readdirSync(dir)) {
      const source = readFileSync(`${dir}/${file}`, "utf8");
      assert.doesNotMatch(source, /appDb|db\/client/, file);
    }
  });
});
