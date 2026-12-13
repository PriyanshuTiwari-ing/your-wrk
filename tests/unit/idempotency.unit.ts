import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { AppError } from "@/server/errors";
import { fake, resetFake } from "@/tests/unit/mock-neon";
import type * as ServiceModule from "@/server/services/idempotency";
import type * as TxModule from "@/server/db/tx";

/** Hashing and input checks on the recording fake. Behaviour against real Postgres and RLS was verified by hand. */
Object.assign(process.env, dummyEnv, {
  DATABASE_URL_MIGRATE: "postgres://savriol_owner:migrate-only@127.0.0.1:5432/savriol",
});

let service: typeof ServiceModule;
let tx: typeof TxModule;
before(async () => {
  service = await import("@/server/services/idempotency");
  tx = await import("@/server/db/tx");
});

const HASH = "a".repeat(64);
const norm = (text: string) => text.replace(/\s+/g, " ").trim();

describe("canonicalSha256", () => {
  it("is independent of key order, at every depth", async () => {
    const a = await service.canonicalSha256({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: undefined } });
    const b = await service.canonicalSha256({ a: { d: [1, { x: 1, y: 2 }] }, b: 1 });
    assert.equal(a, b);
    assert.match(a, /^[0-9a-f]{64}$/);
  });

  it("changes with the content, array order and types", async () => {
    const base = await service.canonicalSha256({ a: [1, 2] });
    assert.notEqual(base, await service.canonicalSha256({ a: [2, 1] }));
    assert.notEqual(base, await service.canonicalSha256({ a: ["1", "2"] }));
    assert.notEqual(base, await service.canonicalSha256({ a: [1, 2], b: null }));
  });

  it("refuses values JSON cannot carry", async () => {
    await assert.rejects(service.canonicalSha256({ a: BigInt(1) }), TypeError);
    await assert.rejects(service.canonicalSha256({ a: Number.NaN }), TypeError);
  });
});

describe("begin and complete input checks", () => {
  it("reject a bad scope or key before any query", async () => {
    resetFake();
    const run = (scope: string, key: string) =>
      tx.withTx({ role: "app_anon" }, (t) =>
        service.begin(t, { scope: scope as "public:x", key, requestSha256: HASH }),
      );
    await assert.rejects(run("inquiry", "k".repeat(20)), /invalid idempotency scope/);
    await assert.rejects(run("other:inquiry", "k".repeat(20)), /invalid idempotency scope/);
    await assert.rejects(run("public:inquiry", "short"), (e) => e instanceof AppError && e.code === "VALIDATION");
    const statements = fake.queries.map((q) => norm(q.text)).filter((t) => !/^(select set_config|begin|commit|rollback)/i.test(t));
    assert.equal(statements.length, 0);
  });

  it("claims with insert ... on conflict do update where expired, returning the row", async () => {
    resetFake();
    await tx
      .withTx({ role: "app_anon" }, (t) =>
        service.begin(t, { scope: "public:inquiry", key: "k".repeat(20), requestSha256: HASH }),
      )
      .catch(() => undefined);
    const claim = fake.queries.map((q) => norm(q.text)).find((t) => t.startsWith("insert into"));
    assert.match(claim ?? "", /on conflict \("scope","key"\) do update/);
    assert.match(claim ?? "", /"expires_at" <= now\(\)/);
    assert.match(claim ?? "", /returning "scope"/);
  });
});
