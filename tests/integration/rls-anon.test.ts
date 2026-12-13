import { Client, DatabaseError } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

/**
 * app_anon, tested the way production reaches it: log in as savriol_app (no table privileges of its own),
 * then `set_config('role', 'app_anon', true)` inside a transaction, as withTx does. Every test runs in
 * BEGIN ... ROLLBACK. Fixtures are seeded through the owner connection and nothing else uses it.
 */

const SHA = "a".repeat(64);
const KEY_PUBLIC = "public-key-0000000001";
const KEY_ADMIN = "admin-key-00000000001";

let app: Client;
let owner: Client;

beforeAll(async () => {
  const urls = inject("pgUrls");
  owner = new Client({ connectionString: urls.owner });
  app = new Client({ connectionString: urls.app });
  await Promise.all([owner.connect(), app.connect()]);

  // --- fixtures (setup only) ---
  await owner.query(`
    insert into case_studies (slug, title, summary, visual, status, published_at, deleted_at) values
      ('rls-published', 'Published', 's', 'storefront', 'published', now(), null),
      ('rls-draft',     'Draft',     's', 'storefront', 'draft',     null,  null),
      ('rls-deleted',   'Deleted',   's', 'storefront', 'published', now(), now())`);
  await owner.query(`
    insert into inquiries (name, email, project_type, budget, message)
    values ('Fixture', 'fixture@example.com', 'web', 'undisclosed', 'a fixture inquiry for the rls tests')`);
  await owner.query(
    `insert into idempotency_keys (scope, key, request_sha256, state, expires_at)
     values ('admin:x', $1, $2, 'completed', now() + interval '1 day')`,
    [KEY_ADMIN, SHA],
  );
  const counts = await owner.query<{ cs: string; inq: string; idem: string }>(
    `select (select count(*) from case_studies where slug like 'rls-%') as cs,
            (select count(*) from inquiries where email = 'fixture@example.com') as inq,
            (select count(*) from idempotency_keys where scope = 'admin:x') as idem`,
  );
  expect(counts.rows[0]).toEqual({ cs: "3", inq: "1", idem: "1" });
});

afterAll(async () => {
  await owner.query("delete from case_studies where slug like 'rls-%'");
  await owner.query("delete from inquiries where email = 'fixture@example.com'");
  await owner.query("delete from idempotency_keys where scope in ('admin:x', 'public:inquiry')");
  await Promise.all([app.end(), owner.end()]);
});

/** Runs `fn` as app_anon inside a transaction that is always rolled back. */
async function asAnon<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  await app.query("begin");
  try {
    await app.query("select set_config('role', 'app_anon', true)");
    return await fn(app);
  } finally {
    await app.query("rollback");
  }
}

/** The error a statement raises. Fails the test if the statement succeeds. */
async function failure(statement: Promise<unknown>): Promise<DatabaseError> {
  try {
    await statement;
  } catch (error) {
    if (error instanceof DatabaseError) return error;
    throw error;
  }
  throw new Error("expected the statement to fail, but it succeeded");
}

const NO_PRIVILEGE = /^permission denied for table /;
const RLS_VIOLATION = /^new row violates row-level security policy/;

const newInquiry = `insert into inquiries (name, email, project_type, budget, message, status, version)
  values ('A', 'a@example.com', 'web', 'undisclosed', 'a message long enough', `;

describe("session identity", () => {
  it("logs in as savriol_app and acts as app_anon only inside the transaction", async () => {
    const inside = await asAnon((c) => c.query("select session_user as s, current_user as u"));
    expect(inside.rows[0]).toEqual({ s: "savriol_app", u: "app_anon" });
    const outside = await app.query("select session_user as s, current_user as u");
    expect(outside.rows[0]).toEqual({ s: "savriol_app", u: "savriol_app" });
  });
});

describe("app_anon: allowed", () => {
  it("selects exactly the one published, not deleted case study", async () => {
    const { rows } = await asAnon((c) => c.query<{ slug: string }>("select slug from case_studies"));
    expect(rows).toEqual([{ slug: "rls-published" }]);
  });

  it("inserts an inquiry (status new, version 1, no RETURNING)", async () => {
    const result = await asAnon((c) => c.query(`${newInquiry} 'new', 1)`));
    expect(result.rowCount).toBe(1);
  });

  it("inserts a pending outbox event with 0 attempts", async () => {
    const result = await asAnon((c) =>
      c.query(
        `insert into outbox_events (event_type, aggregate_id, payload, status, attempts)
         values ('inquiry.created', gen_random_uuid(), '{}', 'pending', 0)`,
      ),
    );
    expect(result.rowCount).toBe(1);
  });

  it("inserts, selects and updates a public:inquiry idempotency key", async () => {
    const { inserted, selected, updated } = await asAnon(async (c) => {
      const inserted = await c.query(
        `insert into idempotency_keys (scope, key, request_sha256, state, expires_at)
         values ('public:inquiry', $1, $2, 'in_progress', now() + interval '1 day')`,
        [KEY_PUBLIC, SHA],
      );
      const selected = await c.query<{ state: string }>(
        "select state from idempotency_keys where scope = 'public:inquiry' and key = $1",
        [KEY_PUBLIC],
      );
      const updated = await c.query(
        `update idempotency_keys set state = 'completed', response_status = 201
         where scope = 'public:inquiry' and key = $1`,
        [KEY_PUBLIC],
      );
      return { inserted, selected, updated };
    });
    expect(inserted.rowCount).toBe(1);
    expect(selected.rows).toEqual([{ state: "in_progress" }]);
    expect(updated.rowCount).toBe(1);
  });

  it("inserts an audit log with actor_type 'anonymous'", async () => {
    const result = await asAnon((c) =>
      c.query("insert into audit_logs (actor_type, action) values ('anonymous', 'inquiry.submitted')"),
    );
    expect(result.rowCount).toBe(1);
  });
});

describe("app_anon: denied", () => {
  it("cannot select inquiries (no privilege)", async () => {
    const error = await asAnon((c) => failure(c.query("select id from inquiries")));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("cannot read a row back through INSERT ... RETURNING", async () => {
    const error = await asAnon((c) => failure(c.query(`${newInquiry} 'new', 1) returning id`)));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("cannot read the fixture inquiry through a WHERE on an inserted row's data either", async () => {
    const error = await asAnon((c) => failure(c.query("select 1 from inquiries where email = 'fixture@example.com'")));
    expect(error.code).toBe("42501");
  });

  it("cannot insert an inquiry with status 'won' (RLS WITH CHECK)", async () => {
    const error = await asAnon((c) => failure(c.query(`${newInquiry} 'won', 1)`)));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(RLS_VIOLATION);
  });

  it("cannot insert an inquiry with version 2 (RLS WITH CHECK)", async () => {
    const error = await asAnon((c) => failure(c.query(`${newInquiry} 'new', 2)`)));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(RLS_VIOLATION);
  });

  it("cannot insert an outbox event that is not pending with 0 attempts (RLS WITH CHECK)", async () => {
    for (const [status, attempts] of [["done", 0], ["pending", 3]] as const) {
      const error = await asAnon((c) =>
        failure(
          c.query(
            `insert into outbox_events (event_type, aggregate_id, payload, status, attempts)
             values ('x', gen_random_uuid(), '{}', $1, $2)`,
            [status, attempts],
          ),
        ),
      );
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(RLS_VIOLATION);
    }
  });

  it("cannot update case_studies (no privilege)", async () => {
    const error = await asAnon((c) => failure(c.query("update case_studies set title = 'pwned' where slug = 'rls-published'")));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("cannot delete from case_studies (no privilege)", async () => {
    const error = await asAnon((c) => failure(c.query("delete from case_studies where slug = 'rls-published'")));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("cannot insert a case study (no privilege)", async () => {
    const error = await asAnon((c) =>
      failure(c.query("insert into case_studies (slug, title, summary, visual) values ('x', 'x', 'x', 'storefront')")),
    );
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("sees 0 rows for a draft or a soft-deleted case study, selected by slug", async () => {
    const { draft, deleted } = await asAnon(async (c) => ({
      draft: await c.query("select id from case_studies where slug = 'rls-draft'"),
      deleted: await c.query("select id from case_studies where slug = 'rls-deleted'"),
    }));
    expect(draft.rowCount).toBe(0);
    expect(deleted.rowCount).toBe(0);
  });

  it("sees 0 rows for the admin:x idempotency key", async () => {
    const result = await asAnon((c) => c.query("select 1 from idempotency_keys where scope = 'admin:x'"));
    expect(result.rowCount).toBe(0);
    const all = await asAnon((c) => c.query<{ scope: string }>("select scope from idempotency_keys"));
    expect(all.rows.every((r) => r.scope.startsWith("public:"))).toBe(true);
  });

  it("cannot update the admin:x idempotency key (0 rows touched)", async () => {
    const result = await asAnon((c) =>
      c.query("update idempotency_keys set state = 'in_progress' where scope = 'admin:x'"),
    );
    expect(result.rowCount).toBe(0);
  });

  it("cannot insert an idempotency key with scope 'admin:y' (RLS WITH CHECK)", async () => {
    const error = await asAnon((c) =>
      failure(
        c.query(
          `insert into idempotency_keys (scope, key, request_sha256, state, expires_at)
           values ('admin:y', $1, $2, 'in_progress', now() + interval '1 day')`,
          [KEY_PUBLIC, SHA],
        ),
      ),
    );
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(RLS_VIOLATION);
  });

  it("cannot move a public key into the admin scope (RLS WITH CHECK on UPDATE)", async () => {
    const error = await asAnon(async (c) => {
      await c.query(
        `insert into idempotency_keys (scope, key, request_sha256, state, expires_at)
         values ('public:inquiry', $1, $2, 'in_progress', now() + interval '1 day')`,
        [KEY_PUBLIC, SHA],
      );
      return failure(c.query("update idempotency_keys set scope = 'admin:z' where scope = 'public:inquiry'"));
    });
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(RLS_VIOLATION);
  });

  it("cannot delete idempotency keys (no privilege)", async () => {
    const error = await asAnon((c) => failure(c.query("delete from idempotency_keys where scope = 'public:inquiry'")));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(NO_PRIVILEGE);
  });

  it("cannot insert an audit log with actor_type 'admin' or 'system' (RLS WITH CHECK)", async () => {
    for (const actor of ["admin", "system"]) {
      const error = await asAnon((c) =>
        failure(c.query("insert into audit_logs (actor_type, action) values ($1, 'x')", [actor])),
      );
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(RLS_VIOLATION);
    }
  });

  it("cannot read audit_logs or outbox_events (no privilege)", async () => {
    for (const table of ["audit_logs", "outbox_events"]) {
      const error = await asAnon((c) => failure(c.query(`select 1 from ${table}`)));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    }
  });

  it('cannot read "user", session, account or the other auth tables (no privilege)', async () => {
    for (const table of ['"user"', "session", "account", "verification", "two_factor", "passkey"]) {
      const error = await asAnon((c) => failure(c.query(`select 1 from ${table}`)));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    }
  });
});

describe("plain savriol_app (no role set)", () => {
  it("cannot select case_studies", async () => {
    await app.query("begin");
    try {
      const error = await failure(app.query("select * from case_studies"));
      expect(error.code).toBe("42501");
      expect(error.message).toMatch(NO_PRIVILEGE);
    } finally {
      await app.query("rollback");
    }
  });

  it("cannot read or write anything else either", async () => {
    for (const sql of ["select 1 from inquiries", "insert into audit_logs (actor_type, action) values ('anonymous', 'x')", 'select 1 from "user"']) {
      await app.query("begin");
      try {
        const error = await failure(app.query(sql));
        expect(error.code).toBe("42501");
        expect(error.message).toMatch(NO_PRIVILEGE);
      } finally {
        await app.query("rollback");
      }
    }
  });
});
