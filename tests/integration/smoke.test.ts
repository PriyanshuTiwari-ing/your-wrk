import { Client } from "pg";
import { inject } from "vitest";
import { afterAll, beforeAll, expect, test } from "vitest";

let client: Client;
beforeAll(async () => {
  client = new Client({ connectionString: inject("pgUrls").app });
  await client.connect();
});
afterAll(() => client.end());

test("select 1 as savriol_app inside set_config role", async () => {
  await client.query("begin");
  try {
    await client.query("select set_config('role', 'savriol_app', true)");
    const { rows } = await client.query<{ one: number; who: string }>("select 1 as one, current_user as who");
    expect(rows[0]).toEqual({ one: 1, who: "savriol_app" });
  } finally {
    await client.query("rollback");
  }
});

test("runtime roles cannot bypass RLS and are not superusers", async () => {
  for (const url of [inject("pgUrls").app, inject("pgUrls").auth]) {
    const c = new Client({ connectionString: url });
    await c.connect();
    const { rows } = await c.query<{ rolbypassrls: boolean; rolsuper: boolean }>(
      "select rolbypassrls, rolsuper from pg_roles where rolname = current_user",
    );
    await c.end();
    expect(rows[0]).toEqual({ rolbypassrls: false, rolsuper: false });
  }
});

test("redis REST endpoint speaks Upstash protocol", async () => {
  const { Redis } = await import("@upstash/redis");
  const r = new Redis(inject("redisRest"));
  await r.set("smoke", "ok");
  expect(await r.get("smoke")).toBe("ok");
});
