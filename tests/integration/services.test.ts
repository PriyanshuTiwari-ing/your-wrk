import { sql } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { AppError } from "@/server/errors";
import { asRole } from "./setup/rls.ts";
import type { CreateInquiryParams } from "@/server/services/inquiries";

/**
 * Reliability guarantees under real concurrency, against the real migrations and real roles. The services,
 * withTx, drizzle and the queries are the production code; only the transport differs (see neon-pg-shim.ts).
 * Turnstile and email are not involved: the service layer is called below the handler.
 *
 * Assertions read the database as app_admin / app_anon through savriol_app. The owner connection only seeds
 * and cleans up fixtures.
 */

// The one seam for the atomicity test: audit inserts are real unless a test arms the failure.
const failure = vi.hoisted(() => ({ armed: false }));
vi.mock("@/server/db/queries/audit", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/db/queries/audit")>();
  return {
    ...original,
    insertAudit: (...args: Parameters<typeof original.insertAudit>) => {
      if (failure.armed) return Promise.reject(new Error("injected failure after the inquiry insert"));
      return original.insertAudit(...args);
    },
  };
});

const ADMIN = { userId: "services-admin", email: "services-admin@example.com", role: "admin" as const };
const RUN = Date.now().toString(36);

let owner: Client;
let reader: Client;
let withTx: typeof import("@/server/db/tx").withTx;
let createInquiry: typeof import("@/server/services/inquiries").createInquiry;
let claimBatch: typeof import("@/server/db/queries/outbox").claimBatch;
let enqueue: typeof import("@/server/db/queries/outbox").enqueue;
let createIn: typeof import("@/server/services/admin-case-studies").createIn;
let updateIn: typeof import("@/server/services/admin-case-studies").updateIn;

beforeAll(async () => {
  const urls = inject("pgUrls");
  // The app's pools read these on first use, so set them before the services are imported.
  /* eslint-disable no-restricted-properties -- test setup points the app at the container's real login roles */
  process.env["DATABASE_URL"] = urls.app;
  process.env["DATABASE_URL_AUTH"] = urls.auth;
  /* eslint-enable no-restricted-properties */

  ({ withTx } = await import("@/server/db/tx"));
  ({ createInquiry } = await import("@/server/services/inquiries"));
  ({ claimBatch, enqueue } = await import("@/server/db/queries/outbox"));
  ({ createIn, updateIn } = await import("@/server/services/admin-case-studies"));

  owner = new Client({ connectionString: urls.owner });
  reader = new Client({ connectionString: urls.app });
  await Promise.all([owner.connect(), reader.connect()]);
  await owner.query(`insert into "user" (id, name, email, role, two_factor_enabled) values ($1, 'Admin', $2, 'admin', true)`, [
    ADMIN.userId,
    ADMIN.email,
  ]);
});

afterAll(async () => {
  await owner.query("delete from outbox_events where request_id like 'svc-%' or event_type = 'services.claim'");
  await owner.query("delete from inquiries where email like 'svc-%@example.com'");
  await owner.query("delete from idempotency_keys where key like 'svc-%'");
  await owner.query("delete from case_studies where slug like 'services-%'");
  await owner.query(`delete from "user" where id = $1`, [ADMIN.userId]);
  // Close the app's own pools (kept on globalThis by server/db/client.ts).
  const pools = (globalThis as Record<symbol, { app?: { end(): Promise<void> }; auth?: { end(): Promise<void> } } | undefined>)[
    Symbol.for("savriol.db.pools")
  ];
  await Promise.all([pools?.app?.end(), pools?.auth?.end()]);
  await Promise.all([owner.end(), reader.end()]);
});

// --- helpers ---------------------------------------------------------------------------------------------

const count = async (role: "app_admin" | "app_anon", query: string, params: unknown[] = []) =>
  asRole(reader, role, async (c) => Number((await c.query<{ n: string }>(query, params)).rows[0]?.n));

function params(n: string, over: Partial<CreateInquiryParams["input"]> = {}, key = `svc-${RUN}-${n}-0000000000`): CreateInquiryParams {
  return {
    input: {
      name: "Ada Lovelace",
      email: `svc-${RUN}-${n}@example.com`,
      message: "We would like to rebuild our product site this quarter.",
      startedAt: Date.now() - 10_000,
      turnstileToken: "turnstile-token-not-checked-here",
      ...over,
    },
    ipHash: "c".repeat(64),
    userAgentFamily: "Chrome",
    idempotencyKey: key,
    requestId: `svc-${RUN}-${n}-${Math.random().toString(36).slice(2, 8)}`,
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The caller's retry for an in_progress key: one more try after 100 ms. */
async function withOneRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof AppError && error.code === "CONFLICT") {
      await sleep(100);
      return fn();
    }
    throw error;
  }
}

// --- 1 & 2: idempotency ----------------------------------------------------------------------------------

describe("idempotency", () => {
  it("5 parallel createInquiry calls with one key and one body create exactly one inquiry and one outbox event", async () => {
    const base = params("race");
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => withOneRetry(() => createInquiry({ ...base, requestId: `${base.requestId}-${i}` }))),
    );

    const ids = new Set(results.map((r) => r.id));
    expect(ids.size).toBe(1);
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(results.filter((r) => r.replayed)).toHaveLength(4);

    const id = results[0]?.id;
    expect(await count("app_admin", "select count(*) as n from inquiries where email = $1", [base.input.email])).toBe(1);
    expect(await count("app_admin", "select count(*) as n from inquiries where id = $1", [id])).toBe(1);
    expect(await count("app_admin", "select count(*) as n from outbox_events where aggregate_id = $1", [id])).toBe(1);
    expect(await count("app_admin", "select count(*) as n from audit_logs where target_id = $1", [id])).toBe(1);
    expect(
      await count("app_anon", "select count(*) as n from idempotency_keys where scope = 'public:inquiry' and key = $1 and state = 'completed'", [
        base.idempotencyKey,
      ]),
    ).toBe(1);
  });

  it("a later retry of the same request replays the stored id", async () => {
    const base = params("replay");
    const first = await createInquiry(base);
    const again = await createInquiry({ ...base, requestId: `${base.requestId}-again` });
    expect(first.replayed).toBe(false);
    expect(again).toEqual({ id: first.id, replayed: true });
    expect(await count("app_admin", "select count(*) as n from inquiries where email = $1", [base.input.email])).toBe(1);
  });

  it("the same key with a different body is IDEMPOTENCY_MISMATCH and writes nothing", async () => {
    const base = params("tamper");
    await createInquiry(base);

    const tampered = params("tamper", { message: "A completely different message from someone else." }, base.idempotencyKey);
    const error = await createInquiry(tampered).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: "IDEMPOTENCY_MISMATCH", status: 409 });

    expect(await count("app_admin", "select count(*) as n from inquiries where email = $1", [base.input.email])).toBe(1);
    expect(await count("app_admin", "select count(*) as n from outbox_events where request_id = $1", [tampered.requestId])).toBe(0);
  });

  it("parallel same-key calls with different bodies: one wins, the rest are mismatches (never two inquiries)", async () => {
    const key = `svc-${RUN}-mix-0000000000`;
    const variants = Array.from({ length: 4 }, (_, i) => params("mix", { message: `Message variant number ${i} for the race.` }, key));
    const settled = await Promise.allSettled(variants.map((p) => withOneRetry(() => createInquiry(p))));

    expect(settled.filter((s) => s.status === "fulfilled")).toHaveLength(1);
    for (const s of settled) {
      if (s.status === "rejected") expect(s.reason).toMatchObject({ code: "IDEMPOTENCY_MISMATCH" });
    }
    expect(await count("app_admin", "select count(*) as n from inquiries where email = $1", [variants[0]?.input.email])).toBe(1);
  });
});

// --- 3: outbox ---------------------------------------------------------------------------------------------

describe("outbox claiming", () => {
  it("5 parallel claimBatch(10) over 20 pending events return 20 unique ids with no duplicates", async () => {
    // Quiesce events left by earlier tests, so the batch under test is exactly the 20 below.
    await owner.query("update outbox_events set status = 'done' where status in ('pending', 'processing')");

    const seeded = await withTx({ role: "app_anon" }, async (tx) => {
      const ids: string[] = [];
      for (let i = 0; i < 20; i++) {
        ids.push(await enqueue(tx, { eventType: "services.claim", aggregateId: crypto.randomUUID(), payload: { n: i } }));
      }
      return ids;
    });
    expect(new Set(seeded).size).toBe(20);

    // Each claim holds its row locks for 500 ms before committing, so all five transactions truly overlap.
    // SKIP LOCKED means nobody waits for anybody: every claim must return while the others still hold locks.
    // (Without it the result is still duplicate-free, because a blocked claimer re-checks the row once the
    // lock is released, but the claimers queue up behind each other, which is what this timing catches.)
    const HOLD_MS = 500;
    const timing: { claimedAt: number; releasedAt: number }[] = [];
    const claims = await Promise.all(
      Array.from({ length: 5 }, () =>
        withTx({ role: "app_worker" }, async (tx) => {
          const events = await claimBatch(tx, 10);
          const claimedAt = performance.now();
          await tx.execute(sql`select pg_sleep(${HOLD_MS / 1000})`);
          timing.push({ claimedAt, releasedAt: performance.now() });
          return events;
        }),
      ),
    );
    expect(timing).toHaveLength(5);
    expect(Math.max(...timing.map((t) => t.claimedAt))).toBeLessThan(Math.min(...timing.map((t) => t.releasedAt)));

    const all = claims.flat();
    const ids = all.map((e) => e.id);
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
    expect([...ids].sort()).toEqual([...seeded].sort());
    expect(claims.map((c) => c.length).sort((a, b) => b - a)).toEqual([10, 10, 0, 0, 0]);
    for (const event of all) {
      expect(event.status).toBe("processing");
      expect(event.attempts).toBe(1);
    }

    // And nothing is left to claim.
    const rest = await withTx({ role: "app_worker" }, (tx) => claimBatch(tx, 10));
    expect(rest).toEqual([]);
  });
});

// --- 4: optimistic concurrency ---------------------------------------------------------------------------

describe("optimistic concurrency", () => {
  it("two concurrent updates at expectedVersion 1: one wins, one gets CONFLICT, one new revision", async () => {
    const created = await withTx({ role: "app_admin", userId: ADMIN.userId, requestId: `svc-${RUN}-occ` }, (tx) =>
      createIn(tx, ADMIN, { slug: `services-occ-${RUN}`, title: "Original", summary: "A case study.", visual: "storefront" }),
    );
    expect(created.version).toBe(1);
    const revisions = () => count("app_admin", "select count(*) as n from case_study_revisions where case_study_id = $1", [created.id]);
    expect(await revisions()).toBe(1);

    const attempt = (title: string) =>
      withTx({ role: "app_admin", userId: ADMIN.userId, requestId: `svc-${RUN}-occ-${title}` }, async (tx) => {
        const change = await updateIn(tx, ADMIN, created.id, { title }, 1);
        await tx.execute(sql`select pg_sleep(0.2)`); // hold the row lock so the other update really waits on it
        return change;
      });
    const settled = await Promise.allSettled([attempt("Writer A"), attempt("Writer B")]);

    const won = settled.filter((s): s is PromiseFulfilledResult<Awaited<ReturnType<typeof attempt>>> => s.status === "fulfilled");
    const lost = settled.filter((s): s is PromiseRejectedResult => s.status === "rejected");
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect(lost[0]?.reason).toBeInstanceOf(AppError);
    expect(lost[0]?.reason).toMatchObject({ code: "CONFLICT", status: 409 });
    expect(won[0]?.value.version).toBe(2);

    expect(await revisions()).toBe(2); // 1 from creation + exactly 1 from the winner
    const row = await asRole(reader, "app_admin", async (c) =>
      (await c.query<{ title: string; version: number }>("select title, version from case_studies where id = $1", [created.id])).rows[0],
    );
    expect(row).toEqual({ title: expect.stringMatching(/^Writer [AB]$/) as string, version: 2 });
    expect(await count("app_admin", "select count(*) as n from audit_logs where target_id = $1 and action = 'case_study.updated'", [created.id])).toBe(1);
  });

  it("a stale update after the fact is also a CONFLICT and changes nothing", async () => {
    const created = await withTx({ role: "app_admin", userId: ADMIN.userId }, (tx) =>
      createIn(tx, ADMIN, { slug: `services-stale-${RUN}`, title: "Original", summary: "A case study.", visual: "dashboard" }),
    );
    await withTx({ role: "app_admin", userId: ADMIN.userId }, (tx) => updateIn(tx, ADMIN, created.id, { title: "Second" }, 1));
    const error = await withTx({ role: "app_admin", userId: ADMIN.userId }, (tx) =>
      updateIn(tx, ADMIN, created.id, { title: "Stale" }, 1),
    ).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "CONFLICT" });
    expect(await count("app_admin", "select count(*) as n from case_study_revisions where case_study_id = $1", [created.id])).toBe(2);
  });
});

// --- 5: atomicity ------------------------------------------------------------------------------------------

describe("atomicity", () => {
  it("a failure after the inquiry insert rolls back the inquiry, the outbox event, the audit row and the idempotency key", async () => {
    const p = params("atomic");
    failure.armed = true;
    try {
      const error = await createInquiry(p).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe("injected failure after the inquiry insert");
    } finally {
      failure.armed = false;
    }

    expect(await count("app_admin", "select count(*) as n from inquiries where email = $1", [p.input.email])).toBe(0);
    expect(await count("app_admin", "select count(*) as n from outbox_events where request_id = $1", [p.requestId])).toBe(0);
    expect(await count("app_admin", "select count(*) as n from audit_logs where request_id = $1", [p.requestId])).toBe(0);
    expect(
      await count("app_anon", "select count(*) as n from idempotency_keys where scope = 'public:inquiry' and key = $1", [p.idempotencyKey]),
    ).toBe(0);

    // The key was not left stuck: the same request now goes through, once.
    const retry = await createInquiry({ ...p, requestId: `${p.requestId}-retry` });
    expect(retry.replayed).toBe(false);
    expect(await count("app_admin", "select count(*) as n from inquiries where email = $1", [p.input.email])).toBe(1);
    expect(await count("app_admin", "select count(*) as n from outbox_events where aggregate_id = $1", [retry.id])).toBe(1);
  });
});
