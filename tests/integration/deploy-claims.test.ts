import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

/** The two numbers docs/backend/DEPLOY.md quotes for a correctly migrated database, checked on one. */

const doc = readFileSync(path.join(import.meta.dirname, "../../docs/backend/DEPLOY.md"), "utf8");
const journal = JSON.parse(readFileSync(path.join(import.meta.dirname, "../../drizzle/meta/_journal.json"), "utf8")) as {
  entries: unknown[];
};

let owner: Client;
beforeAll(async () => {
  owner = new Client({ connectionString: inject("pgUrls").owner });
  await owner.connect();
});
afterAll(() => owner.end());

describe("DEPLOY.md claims about a migrated database", () => {
  it("`select count(*) from pg_policies` returns the number the doc says", async () => {
    const quoted = /pg_policies;` returns \*\*(\d+)\*\*/.exec(doc)?.[1];
    expect(quoted, "the doc no longer quotes a policy count").toBeDefined();
    const { rows } = await owner.query<{ n: string }>("select count(*) as n from pg_policies");
    expect(Number(rows[0]?.n)).toBe(Number(quoted));
  });

  it("db:verify's `7 migrations applied` is the number of migrations in the journal and in the database", async () => {
    const quoted = /`ok, (\d+) migrations applied and unchanged`/.exec(doc)?.[1];
    expect(quoted, "the doc no longer quotes a migration count").toBeDefined();
    const { rows } = await owner.query<{ n: string }>("select count(*) as n from drizzle.__drizzle_migrations");
    expect(Number(rows[0]?.n)).toBe(Number(quoted));
    expect(journal.entries).toHaveLength(Number(quoted));
  });

  it("the auth-table policies the doc warns about exist (savriol_auth was created before the migrations)", async () => {
    const { rows } = await owner.query<{ tablename: string }>(
      "select tablename from pg_policies where 'savriol_auth' = any(roles) order by 1",
    );
    expect(rows.map((r) => r.tablename)).toEqual(["account", "passkey", "session", "two_factor", "user", "verification"]);
  });
});
