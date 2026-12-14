import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { checksumTables, formatReport, normalizeBefore, TABLES } from "../../scripts/lib/checksum.ts";

/**
 * The backup drill's checksum (scripts/lib/checksum.ts) against the real schema. The checksum must be stable for
 * unchanged data, change for any change inside its window, ignore rows newer than --before, and never write.
 */

const OLD = "2026-01-01T00:00:00Z";
const OLD_LATER = "2026-01-02T00:00:00Z"; // distinct, so "the newest row" never depends on a random id tiebreak
const CUTOFF = "2026-06-01T00:00:00Z";
const NEWER = "2026-09-01T00:00:00Z";

let owner: Client;
let app: Client;

beforeAll(async () => {
  const urls = inject("pgUrls");
  owner = new Client({ connectionString: urls.owner });
  app = new Client({ connectionString: urls.app });
  await Promise.all([owner.connect(), app.connect()]);

  await owner.query(
    `insert into case_studies (slug, title, summary, visual, status, published_at, created_at) values
       ('cs-sum-a', 'A', 's', 'storefront', 'published', $1, $1),
       ('cs-sum-b', 'B', 's', 'dashboard',  'draft',     null, $1)`,
    [OLD],
  );
  await owner.query(
    `insert into inquiries (name, email, project_type, budget, message, created_at) values
       ('Ada', 'cs-sum-1@example.com', 'web', 'undisclosed', 'first fixture inquiry for the checksum', $1),
       ('Bob', 'cs-sum-2@example.com', 'web', '5k_15k',      'second fixture inquiry for the checksum', $2)`,
    [OLD, OLD_LATER],
  );
  await owner.query(
    `insert into audit_logs (actor_type, action, target_id, occurred_at) values
       ('system', 'checksum.fixture', 'cs-sum-a', $1), ('system', 'checksum.fixture', 'cs-sum-b', $1)`,
    [OLD],
  );
});

afterAll(async () => {
  // audit_logs is append-only by design, so its fixture rows stay (nothing else reads them).
  await owner.query("delete from case_studies where slug like 'cs-sum-%'");
  await owner.query("delete from inquiries where email like 'cs-sum-%@example.com'");
  await Promise.all([owner.end(), app.end()]);
});

const run = (options?: Parameters<typeof checksumTables>[1]) => checksumTables(owner, options);
const find = (report: Awaited<ReturnType<typeof run>>, table: string) => {
  const found = report.tables.find((t) => t.table === table);
  if (!found) throw new Error(`no ${table} in the report`);
  return found;
};

describe("checksumTables", () => {
  it("reports the three tables, with counts and md5 values", async () => {
    const report = await run();
    expect(report.tables.map((t) => t.table)).toEqual(TABLES.map((t) => t.name));
    for (const t of report.tables) {
      expect(t.md5).toMatch(/^[0-9a-f]{32}$/);
      expect(t.hashedRows).toBe(t.rows); // far below the 10,000-row window
    }
    expect(find(report, "case_studies").rows).toBeGreaterThanOrEqual(2);
    expect(find(report, "inquiries").rows).toBeGreaterThanOrEqual(2);
    expect(find(report, "audit_logs").rows).toBeGreaterThanOrEqual(2);
    expect(report.overall).toMatch(/^[0-9a-f]{32}$/);
  });

  it("is identical on a second run, and from a different connection (unchanged data, unchanged checksum)", async () => {
    const other = new Client({ connectionString: inject("pgUrls").owner });
    await other.connect();
    try {
      const first = await run();
      expect(await run()).toEqual(first);
      expect(await checksumTables(other)).toEqual(first);
    } finally {
      await other.end();
    }
  });

  it("changes when a case study's content changes, and only that table's md5", async () => {
    const before = await run();
    await owner.query("update case_studies set summary = 'changed' where slug = 'cs-sum-a'");
    const after = await run();
    expect(find(after, "case_studies").md5).not.toBe(find(before, "case_studies").md5);
    expect(find(after, "case_studies").rows).toBe(find(before, "case_studies").rows);
    expect(find(after, "inquiries")).toEqual(find(before, "inquiries"));
    expect(find(after, "audit_logs")).toEqual(find(before, "audit_logs"));
    expect(after.overall).not.toBe(before.overall);

    // Writing the old text back is still a change: the version and updated_at triggers fired. A restore that
    // reproduced the text but not the row would be caught the same way.
    await owner.query("update case_studies set summary = 's' where slug = 'cs-sum-a'");
    expect(find(await run(), "case_studies").md5).not.toBe(find(before, "case_studies").md5);
  });

  it("changes when a row is added (and is restored exactly when it is removed), and for a one-character edit", async () => {
    const base = await run();
    await owner.query(
      "insert into inquiries (name, email, project_type, budget, message, created_at) values ('C', 'cs-sum-3@example.com', 'web', 'undisclosed', 'a third fixture inquiry', $1)",
      [OLD],
    );
    const added = await run();
    expect(find(added, "inquiries").rows).toBe(find(base, "inquiries").rows + 1);
    expect(find(added, "inquiries").md5).not.toBe(find(base, "inquiries").md5);
    await owner.query("delete from inquiries where email = 'cs-sum-3@example.com'");
    expect(await run()).toEqual(base); // no trigger runs on insert or delete, so the data is exactly as before

    await owner.query("update inquiries set message = 'first fixture inquiry for the checksuM' where email = 'cs-sum-1@example.com'");
    const edited = await run();
    expect(find(edited, "inquiries").md5).not.toBe(find(base, "inquiries").md5);
    expect(find(edited, "inquiries").rows).toBe(find(base, "inquiries").rows);
  });

  it("--before ignores rows created after the cutoff, so new traffic cannot make a good restore look bad", async () => {
    const pinned = await run({ before: CUTOFF });
    await owner.query(
      "insert into inquiries (name, email, project_type, budget, message, created_at) values ('Late', 'cs-sum-late@example.com', 'web', 'undisclosed', 'arrived after the backup point', $1)",
      [NEWER],
    );
    await owner.query("insert into audit_logs (actor_type, action, occurred_at) values ('system', 'checksum.late', $1)", [NEWER]);
    await owner.query("insert into case_studies (slug, title, summary, visual, created_at) values ('cs-sum-late', 'L', 's', 'storefront', $1)", [NEWER]);
    try {
      expect(await run({ before: CUTOFF })).toEqual(pinned);
      // Without the cutoff the same new rows are visible: that is the false alarm --before prevents.
      const unpinned = await run();
      expect(find(unpinned, "inquiries").rows).toBe(find(pinned, "inquiries").rows + 1);
    } finally {
      await owner.query("delete from inquiries where email = 'cs-sum-late@example.com'");
      await owner.query("delete from case_studies where slug = 'cs-sum-late'");
    }
  });

  it("--before also catches a change made to an older row", async () => {
    const pinned = await run({ before: CUTOFF });
    await owner.query("update inquiries set name = 'Ada L.' where email = 'cs-sum-1@example.com'");
    try {
      expect(find(await run({ before: CUTOFF }), "inquiries").md5).not.toBe(find(pinned, "inquiries").md5);
    } finally {
      await owner.query("update inquiries set name = 'Ada' where email = 'cs-sum-1@example.com'");
    }
  });

  it("hashes only the newest rows when a table is larger than the window", async () => {
    const full = await run();
    const windowed = await run({ windowRows: 1 });
    const t = find(windowed, "inquiries");
    expect(t.hashedRows).toBe(1);
    expect(t.rows).toBe(find(full, "inquiries").rows); // the count is always of all rows
    expect(t.md5).not.toBe(find(full, "inquiries").md5);

    // A row older than the window can change without the windowed checksum noticing; the full one does.
    await owner.query("update inquiries set name = 'Ada L.' where email = 'cs-sum-1@example.com'");
    try {
      expect(find(await run({ windowRows: 1 }), "inquiries").md5).toBe(t.md5);
      expect(find(await run(), "inquiries").md5).not.toBe(find(full, "inquiries").md5);
    } finally {
      await owner.query("update inquiries set name = 'Ada' where email = 'cs-sum-1@example.com'");
    }
  });

  it("is read-only: one READ ONLY repeatable-read transaction, only SELECT and SET LOCAL inside, always rolled back", async () => {
    const sent: string[] = [];
    const recording = new Proxy(owner, {
      get(target, prop, receiver) {
        if (prop !== "query") return Reflect.get(target, prop, receiver) as unknown;
        return (...args: unknown[]) => {
          const first = args[0];
          sent.push(typeof first === "string" ? first.trim().replace(/\s+/g, " ") : "<non-text query>");
          return (target.query as (...a: unknown[]) => unknown)(...args);
        };
      },
    });
    await checksumTables(recording);

    const begin = sent.findIndex((sql) => /^begin/i.test(sql));
    expect(sent[begin]).toBe("begin read only isolation level repeatable read");
    expect(sent.at(-1)).toBe("rollback");
    for (const sql of sent) {
      expect(sql, "unexpected statement").toMatch(/^(select|begin read only isolation level repeatable read|set local timezone|rollback)\b/i);
    }
    expect(sent.filter((sql) => /^(insert|update|delete|truncate|create|drop|alter|grant)\b/i.test(sql))).toEqual([]);

    // And the database agrees: inside such a transaction a write is refused.
    await owner.query("begin read only isolation level repeatable read");
    await expect(owner.query("insert into audit_logs (actor_type, action) values ('system', 'x')")).rejects.toMatchObject({ code: "25006" });
    await owner.query("rollback");
    expect((await owner.query<{ in_tx: boolean }>("select now() <> statement_timestamp() as in_tx")).rows[0]?.in_tx).toBe(false);
  });

  it("refuses a role that cannot bypass row-level security instead of reporting zeros", async () => {
    await expect(checksumTables(app)).rejects.toThrow(/cannot bypass row-level security/);
  });

  it("rejects bad options", async () => {
    await expect(run({ before: "not a date" })).rejects.toThrow(/not a valid timestamp/);
    await expect(run({ windowRows: 0 })).rejects.toThrow(/positive integer/);
    expect(normalizeBefore("2026-12-14T09:55:00+02:00")).toBe("2026-12-14T07:55:00.000Z");
    expect(normalizeBefore(undefined)).toBeNull();
  });
});

describe("formatReport", () => {
  it("warns when everything is empty (the md5 of nothing matches any other nothing)", async () => {
    const empty = await run({ before: "2000-01-01T00:00:00Z" });
    expect(empty.tables.every((t) => t.rows === 0)).toBe(true);
    const text = formatReport(empty, "h");
    expect(text).toMatch(/WARNING: every table is empty/);
    expect(text).toContain("md5=d41d8cd98f00b204e9800998ecf8427e"); // the md5 of an empty string, for every table
  });

  it("notes a table with no rows in the window, and says nothing when all have rows", async () => {
    const partial = await run();
    expect(formatReport(partial, "h")).not.toMatch(/WARNING|NOTE/);
    const withEmpty = { ...partial, tables: partial.tables.map((t, i) => (i === 2 ? { ...t, rows: 0, hashedRows: 0 } : t)) };
    expect(formatReport(withEmpty, "h")).toMatch(/NOTE: audit_logs has no rows/);
  });

  it("prints counts and md5 values and the host, and nothing else", async () => {
    const text = formatReport(await run({ before: CUTOFF }), "ep-example.neon.tech");
    expect(text).toMatch(/^db:checksum host=ep-example\.neon\.tech window=newest 10000 rows per table before=2026-06-01T00:00:00\.000Z/);
    expect(text.split("\n")).toHaveLength(5); // header, three tables, overall
    expect(text).not.toMatch(/@example\.com|Ada|fixture|postgres/i);
  });
});
