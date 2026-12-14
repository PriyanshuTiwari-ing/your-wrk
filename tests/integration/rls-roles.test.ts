import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { asRole, failure, inTx, NO_PRIVILEGE, RLS_VIOLATION } from "./setup/rls.ts";

/**
 * app_admin, app_worker, savriol_auth and audit immutability, against the real migrations and real login roles.
 * savriol_app / savriol_auth log in as themselves; app_admin / app_worker are reached with a transaction-local
 * set_config('role', ...), as withTx does. Every test ends in ROLLBACK. The owner connection seeds fixtures
 * and is used for the one check that is about the owner (the append-only trigger); nothing else.
 */

const ADMIN_ID = "rls-roles-admin";
const SHA = "b".repeat(64);
const INQUIRY_COUNT = 4;

let owner: Client;
let app: Client;
let app2: Client;
let auth: Client;
let caseStudyId: string;
let inquiryId: string;
let outboxIds: string[];
let totalInquiries: number;

beforeAll(async () => {
  const urls = inject("pgUrls");
  owner = new Client({ connectionString: urls.owner });
  app = new Client({ connectionString: urls.app });
  app2 = new Client({ connectionString: urls.app });
  auth = new Client({ connectionString: urls.auth });
  await Promise.all([owner.connect(), app.connect(), app2.connect(), auth.connect()]);

  // --- fixtures (setup only) ---
  await owner.query(
    `insert into "user" (id, name, email, role, two_factor_enabled)
     values ($1, 'Admin', 'rls-roles-admin@example.com', 'admin', true)`,
    [ADMIN_ID],
  );
  const cs = await owner.query<{ id: string }>(`
    insert into case_studies (slug, title, summary, visual, status, published_at, deleted_at) values
      ('rls-roles-published', 'Published', 's', 'storefront', 'published', now(), null),
      ('rls-roles-draft',     'Draft',     's', 'storefront', 'draft',     null,  null),
      ('rls-roles-deleted',   'Deleted',   's', 'storefront', 'published', now(), now())
    returning id`);
  caseStudyId = cs.rows[0]?.id ?? "";
  for (let i = 0; i < INQUIRY_COUNT; i++) {
    const r = await owner.query<{ id: string }>(
      `insert into inquiries (name, email, project_type, budget, message)
       values ('Fixture', $1, 'web', 'undisclosed', 'a fixture inquiry for the rls tests') returning id`,
      [`rls-roles-${i}@example.com`],
    );
    if (i === 0) inquiryId = r.rows[0]?.id ?? "";
  }
  const ob = await owner.query<{ id: string }>(
    `insert into outbox_events (event_type, aggregate_id, payload)
     select 'rls-roles.claim', gen_random_uuid(), '{}' from generate_series(1, 2) returning id`,
  );
  outboxIds = ob.rows.map((r) => r.id);
  await owner.query(
    `insert into idempotency_keys (scope, key, request_sha256, state, expires_at) values
       ('public:rls-roles', 'public-key-0000000002', $1, 'completed', now() + interval '1 day'),
       ('admin:rls-roles',  'admin-key-00000000002', $1, 'completed', now() + interval '1 day')`,
    [SHA],
  );
  totalInquiries = Number((await owner.query<{ n: string }>("select count(*) as n from inquiries")).rows[0]?.n);
  expect(totalInquiries).toBeGreaterThanOrEqual(INQUIRY_COUNT);
  expect(caseStudyId).not.toBe("");
  expect(inquiryId).not.toBe("");
});

afterAll(async () => {
  await owner.query("delete from outbox_events where event_type = 'rls-roles.claim'");
  await owner.query("delete from inquiries where email like 'rls-roles-%@example.com'");
  await owner.query("delete from case_studies where slug like 'rls-roles-%'");
  await owner.query("delete from idempotency_keys where scope like '%:rls-roles%'");
  await owner.query(`delete from "user" where id like 'rls-roles-%'`);
  await Promise.all([owner.end(), app.end(), app2.end(), auth.end()]);
});

const asAdmin = <T>(fn: (c: Client) => Promise<T>, userId: string | null = ADMIN_ID) =>
  asRole(app, "app_admin", fn, userId ? { "app.user_id": userId } : {});
const asWorker = <T>(fn: (c: Client) => Promise<T>) => asRole(app, "app_worker", fn);

// ---------------------------------------------------------------------------------------------------------
describe("app_admin: allowed", () => {
  it("reads every case study, drafts and soft-deleted included", async () => {
    const { rows } = await asAdmin((c) =>
      c.query<{ slug: string }>("select slug from case_studies where slug like 'rls-roles-%' order by slug"),
    );
    expect(rows.map((r) => r.slug)).toEqual(["rls-roles-deleted", "rls-roles-draft", "rls-roles-published"]);
  });

  it("updates a case study with a version check (a stale version touches nothing)", async () => {
    const { fresh, stale, version } = await asAdmin(async (c) => {
      const fresh = await c.query("update case_studies set title = 'Renamed' where id = $1 and version = 1", [caseStudyId]);
      const stale = await c.query("update case_studies set title = 'Lost update' where id = $1 and version = 1", [caseStudyId]);
      const read = await c.query<{ version: number; title: string }>(
        "select version, title from case_studies where id = $1",
        [caseStudyId],
      );
      return { fresh, stale, version: read.rows[0] };
    });
    expect(fresh.rowCount).toBe(1);
    expect(stale.rowCount).toBe(0);
    expect(version).toEqual({ version: 2, title: "Renamed" });
  });

  it("reads all inquiries", async () => {
    const { rows } = await asAdmin((c) => c.query<{ n: string }>("select count(*) as n from inquiries"));
    expect(Number(rows[0]?.n)).toBe(totalInquiries);
  });

  it("inserts an audit log with actor_type 'admin' and actor_id = app.user_id", async () => {
    const result = await asAdmin((c) =>
      c.query("insert into audit_logs (actor_type, actor_id, action) values ('admin', $1, 'case_study.updated')", [ADMIN_ID]),
    );
    expect(result.rowCount).toBe(1);
  });

  it('reads the safe columns of "user"', async () => {
    const { rows } = await asAdmin((c) =>
      c.query(`select id, name, email, role, two_factor_enabled, created_at from "user" where id = $1`, [ADMIN_ID]),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: ADMIN_ID, role: "admin", two_factor_enabled: true });
  });

  it("reads and writes admin: idempotency keys, and sees only those", async () => {
    const { rows, inserted } = await asAdmin(async (c) => ({
      rows: (await c.query<{ scope: string }>("select scope from idempotency_keys")).rows,
      inserted: await c.query(
        `insert into idempotency_keys (scope, key, request_sha256, state, expires_at)
         values ('admin:rls-roles-new', 'admin-key-00000000003', $1, 'in_progress', now() + interval '1 day')`,
        [SHA],
      ),
    }));
    expect(rows).toEqual([{ scope: "admin:rls-roles" }]);
    expect(inserted.rowCount).toBe(1);
  });
});

describe("app_admin: denied", () => {
  it("cannot insert an audit log whose actor_id differs from app.user_id (RLS WITH CHECK)", async () => {
    const error = await asAdmin((c) =>
      failure(c.query("insert into audit_logs (actor_type, actor_id, action) values ('admin', 'someone-else', 'x')")),
    );
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(RLS_VIOLATION);
  });

  it("cannot insert an audit log when app.user_id is not set, with or without an actor_id", async () => {
    for (const actor of ["someone-else", null]) {
      const error = await asAdmin(
        (c) => failure(c.query("insert into audit_logs (actor_type, actor_id, action) values ('admin', $1, 'x')", [actor])),
        null,
      );
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(RLS_VIOLATION);
    }
  });

  it("cannot insert an audit log as 'anonymous' or 'system'", async () => {
    for (const actorType of ["anonymous", "system"]) {
      const error = await asAdmin((c) =>
        failure(c.query("insert into audit_logs (actor_type, actor_id, action) values ($1, $2, 'x')", [actorType, ADMIN_ID])),
      );
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(RLS_VIOLATION);
    }
  });

  it("cannot update audit_logs (no privilege)", async () => {
    const error = await asAdmin((c) => failure(c.query("update audit_logs set action = 'tampered'")));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("cannot delete from audit_logs (no privilege)", async () => {
    const error = await asAdmin((c) => failure(c.query("delete from audit_logs")));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it('cannot read the unsafe columns of "user" (select * or a ban column)', async () => {
    for (const sql of [`select * from "user"`, `select banned from "user"`, `select ban_reason from "user"`, `select image from "user"`]) {
      const error = await asAdmin((c) => failure(c.query(sql)));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    }
  });

  it("cannot read password hashes or tokens (account, session, two_factor, verification, passkey)", async () => {
    for (const sql of [
      "select password from account",
      "select token from session",
      "select secret from two_factor",
      "select value from verification",
      "select public_key from passkey",
    ]) {
      const error = await asAdmin((c) => failure(c.query(sql)));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    }
  });

  it('cannot write session or "user"', async () => {
    for (const sql of [
      `insert into session (id, expires_at, token, updated_at, user_id) values ('s1', now(), 't1', now(), '${ADMIN_ID}')`,
      "update session set expires_at = now()",
      "delete from session",
      `update "user" set role = 'admin' where id = '${ADMIN_ID}'`,
      `delete from "user"`,
    ]) {
      const error = await asAdmin((c) => failure(c.query(sql)));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    }
  });

  it("sees 0 rows of the public: idempotency scope", async () => {
    const result = await asAdmin((c) => c.query("select 1 from idempotency_keys where scope like 'public:%'"));
    expect(result.rowCount).toBe(0);
  });

  it("cannot insert an idempotency key with a public: scope (RLS WITH CHECK)", async () => {
    const error = await asAdmin((c) =>
      failure(
        c.query(
          `insert into idempotency_keys (scope, key, request_sha256, state, expires_at)
           values ('public:inquiry', 'public-key-0000000009', $1, 'in_progress', now() + interval '1 day')`,
          [SHA],
        ),
      ),
    );
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(RLS_VIOLATION);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("audit immutability: the append-only trigger (second layer, verified as the owner)", () => {
  /** The owner has every table privilege, so only the trigger stands between it and the audit trail. */
  function ownerTx<T>(fn: (c: Client) => Promise<T>): Promise<T> {
    return inTx(owner, async (c) => {
      await c.query("insert into audit_logs (actor_type, action) values ('system', 'rls-roles.immutability')");
      return fn(c);
    });
  }

  it("refuses UPDATE", async () => {
    const error = await ownerTx((c) => failure(c.query("update audit_logs set action = 'tampered'")));
    expect(error.message).toBe("audit_logs is append-only");
    expect(error.code).toBe("P0001");
  });

  it("refuses DELETE", async () => {
    const error = await ownerTx((c) => failure(c.query("delete from audit_logs")));
    expect(error.message).toBe("audit_logs is append-only");
    expect(error.code).toBe("P0001");
  });

  it("refuses TRUNCATE", async () => {
    const error = await ownerTx((c) => failure(c.query("truncate audit_logs")));
    expect(error.message).toBe("audit_logs is append-only");
    expect(error.code).toBe("P0001");
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("app_worker: allowed", () => {
  it("claims outbox events with FOR UPDATE SKIP LOCKED: concurrent workers get different rows", async () => {
    const claim = `select id from outbox_events
                   where event_type = 'rls-roles.claim' and status = 'pending' and next_attempt_at <= now()
                   order by created_at, id for update skip locked limit 1`;
    await app.query("begin");
    await app2.query("begin");
    try {
      await app.query("select set_config('role', 'app_worker', true)");
      await app2.query("select set_config('role', 'app_worker', true)");

      const first = await app.query<{ id: string }>(claim);
      const second = await app2.query<{ id: string }>(claim);
      expect(first.rows).toHaveLength(1);
      expect(second.rows).toHaveLength(1);
      expect(first.rows[0]?.id).not.toBe(second.rows[0]?.id);
      expect([first.rows[0]?.id, second.rows[0]?.id].sort()).toEqual([...outboxIds].sort());

      // Both rows are locked by the two sessions above: a third worker finds nothing instead of blocking.
      // (It must be a third connection: a session never skips its own locks.)
      const third = new Client({ connectionString: inject("pgUrls").app });
      await third.connect();
      try {
        const none = await asRole(third, "app_worker", (c) => c.query(claim));
        expect(none.rowCount).toBe(0);
      } finally {
        await third.end();
      }

      const marked = await app.query(
        "update outbox_events set status = 'processing', attempts = attempts + 1 where id = $1",
        [first.rows[0]?.id],
      );
      expect(marked.rowCount).toBe(1);
    } finally {
      await app.query("rollback");
      await app2.query("rollback");
    }
  });

  it("updates the email status columns of an inquiry", async () => {
    const { result, row } = await asWorker(async (c) => {
      const updated = await c.query(
        "update inquiries set client_email_status = 'sent', founder_email_status = 'sent' where id = $1",
        [inquiryId],
      );
      const read = await c.query<{ client_email_status: string; founder_email_status: string }>(
        "select client_email_status, founder_email_status from inquiries where id = $1",
        [inquiryId],
      );
      return { result: updated, row: read.rows[0] };
    });
    expect(result.rowCount).toBe(1);
    expect(row).toEqual({ client_email_status: "sent", founder_email_status: "sent" });
  });

  it("reads inquiries and case studies, and writes system audit logs and webhook receipts", async () => {
    const out = await asWorker(async (c) => ({
      inquiries: (await c.query("select 1 from inquiries")).rowCount,
      drafts: (await c.query("select 1 from case_studies where slug = 'rls-roles-draft'")).rowCount,
      audit: (await c.query("insert into audit_logs (actor_type, action) values ('system', 'outbox.sent')")).rowCount,
      receipt: (await c.query("insert into webhook_receipts (provider, event_id) values ('resend', 'evt_rls_roles')")).rowCount,
    }));
    expect(out).toEqual({ inquiries: totalInquiries, drafts: 1, audit: 1, receipt: 1 });
  });
});

describe("app_worker: denied", () => {
  it("cannot update inquiries.status (column privilege)", async () => {
    const error = await asWorker((c) => failure(c.query("update inquiries set status = 'won' where id = $1", [inquiryId])));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("cannot update other inquiry columns (message, email, name)", async () => {
    for (const col of ["message", "email", "name"]) {
      const error = await asWorker((c) => failure(c.query(`update inquiries set ${col} = 'x' where id = $1`, [inquiryId])));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    }
  });

  it("cannot delete inquiries", async () => {
    const error = await asWorker((c) => failure(c.query("delete from inquiries where id = $1", [inquiryId])));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("cannot insert inquiries", async () => {
    const error = await asWorker((c) =>
      failure(
        c.query(
          "insert into inquiries (name, email, project_type, budget, message) values ('A', 'a@example.com', 'web', 'undisclosed', 'long enough message')",
        ),
      ),
    );
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("cannot update case_studies", async () => {
    const error = await asWorker((c) => failure(c.query("update case_studies set title = 'x' where id = $1", [caseStudyId])));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("cannot insert an audit log with actor_type 'admin' or 'anonymous' (RLS WITH CHECK)", async () => {
    for (const actorType of ["admin", "anonymous"]) {
      const error = await asWorker((c) =>
        failure(c.query("insert into audit_logs (actor_type, actor_id, action) values ($1, $2, 'x')", [actorType, ADMIN_ID])),
      );
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(RLS_VIOLATION);
    }
  });

  it("cannot update or delete audit_logs (no privilege)", async () => {
    for (const sql of ["update audit_logs set action = 'x'", "delete from audit_logs"]) {
      const error = await asWorker((c) => failure(c.query(sql)));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    }
  });

  it("cannot read the auth tables or idempotency keys", async () => {
    for (const table of ['"user"', "session", "account", "idempotency_keys"]) {
      const error = await asWorker((c) => failure(c.query(`select 1 from ${table}`)));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("savriol_auth", () => {
  it("has CRUD on user, session, account and verification", async () => {
    const out = await inTx(auth, async (c) => {
      const steps: Record<string, number | null> = {};
      steps["user.insert"] = (
        await c.query(`insert into "user" (id, name, email) values ('rls-roles-auth', 'Auth', 'rls-roles-auth@example.com')`)
      ).rowCount;
      steps["user.update"] = (await c.query(`update "user" set name = 'Renamed' where id = 'rls-roles-auth'`)).rowCount;
      steps["user.select"] = (await c.query(`select 1 from "user" where id = 'rls-roles-auth'`)).rowCount;

      steps["session.insert"] = (
        await c.query(
          `insert into session (id, expires_at, token, updated_at, user_id)
           values ('rls-roles-s', now() + interval '1 day', 'rls-roles-token', now(), 'rls-roles-auth')`,
        )
      ).rowCount;
      steps["session.update"] = (await c.query(`update session set ip_address = '203.0.113.1' where id = 'rls-roles-s'`)).rowCount;
      steps["session.select"] = (await c.query("select 1 from session where id = 'rls-roles-s'")).rowCount;
      steps["session.delete"] = (await c.query("delete from session where id = 'rls-roles-s'")).rowCount;

      steps["account.insert"] = (
        await c.query(
          `insert into account (id, account_id, provider_id, user_id, password, updated_at)
           values ('rls-roles-a', 'x', 'credential', 'rls-roles-auth', 'hash', now())`,
        )
      ).rowCount;
      steps["account.update"] = (await c.query("update account set password = 'hash2' where id = 'rls-roles-a'")).rowCount;
      steps["account.select"] = (await c.query("select 1 from account where id = 'rls-roles-a'")).rowCount;
      steps["account.delete"] = (await c.query("delete from account where id = 'rls-roles-a'")).rowCount;

      steps["verification.insert"] = (
        await c.query(
          "insert into verification (id, identifier, value, expires_at) values ('rls-roles-v', 'i', 'v', now() + interval '1 hour')",
        )
      ).rowCount;
      steps["verification.update"] = (await c.query("update verification set value = 'v2' where id = 'rls-roles-v'")).rowCount;
      steps["verification.select"] = (await c.query("select 1 from verification where id = 'rls-roles-v'")).rowCount;
      steps["verification.delete"] = (await c.query("delete from verification where id = 'rls-roles-v'")).rowCount;

      steps["user.delete"] = (await c.query(`delete from "user" where id = 'rls-roles-auth'`)).rowCount;
      return steps;
    });
    expect(Object.keys(out)).toHaveLength(16);
    expect(Object.values(out).every((n) => n === 1)).toBe(true);
  });

  it("cannot read inquiries, case_studies or the other business tables", async () => {
    for (const table of ["inquiries", "case_studies", "outbox_events", "audit_logs", "idempotency_keys", "media_assets"]) {
      const error = await inTx(auth, (c) => failure(c.query(`select 1 from ${table}`)));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    }
  });

  it("cannot write inquiries, case_studies or audit_logs", async () => {
    for (const sql of [
      "update inquiries set status = 'won'",
      "delete from inquiries",
      "update case_studies set title = 'x'",
      "insert into audit_logs (actor_type, action) values ('system', 'x')",
    ]) {
      const error = await inTx(auth, (c) => failure(c.query(sql)));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("cross-role leak under pooling", () => {
  it("30 concurrent transactions alternating app_admin and app_anon never contaminate each other", async () => {
    // 3 physical connections for 30 transactions: every connection is reused about 10 times.
    const pool = new Pool({ connectionString: inject("pgUrls").app, max: 3 });
    type Result = { kind: "rows"; n: number } | { kind: "error"; code: string; message: string };
    try {
      const outcomes = await Promise.all(
        Array.from({ length: 30 }, async (_, i) => {
          const role = i % 2 === 0 ? "app_admin" : "app_anon";
          const client = await pool.connect();
          try {
            // A reused connection must arrive with no role left over from the previous transaction.
            const before = (await client.query<{ u: string }>("select current_user as u")).rows[0]?.u;
            await client.query("begin");
            await client.query("select set_config('role', $1, true)", [role]);
            await client.query("select pg_sleep(0.02)"); // keep the transactions overlapping
            let result: Result;
            try {
              const r = await client.query<{ n: string }>("select count(*) as n from inquiries");
              result = { kind: "rows", n: Number(r.rows[0]?.n) };
            } catch (error) {
              const e = error as { code?: string; message: string };
              result = { kind: "error", code: e.code ?? "", message: e.message };
            }
            await client.query("rollback");
            const after = (await client.query<{ u: string }>("select current_user as u")).rows[0]?.u;
            return { role, before, after, result };
          } finally {
            client.release();
          }
        }),
      );

      expect(outcomes).toHaveLength(30);
      expect(outcomes.filter((o) => o.role === "app_anon")).toHaveLength(15);
      expect(outcomes.filter((o) => o.role === "app_admin")).toHaveLength(15);
      for (const o of outcomes) {
        expect(o.before).toBe("savriol_app");
        expect(o.after).toBe("savriol_app");
        if (o.role === "app_anon") {
          expect(o.result.kind).toBe("error");
          if (o.result.kind === "error") {
            expect(o.result.code).toBe("42501");
            expect(o.result.message).toMatch(NO_PRIVILEGE);
          }
        } else {
          expect(o.result).toEqual({ kind: "rows", n: totalInquiries });
        }
      }
    } finally {
      await pool.end();
    }
  });
});
