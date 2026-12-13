import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { before, beforeEach, describe, it, mock } from "node:test";
import { neonConfig } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import ws from "ws";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { AppError } from "@/server/errors";
import { fake, resetFake } from "@/tests/unit/mock-neon";
import type * as ClientModule from "@/server/db/client";
import type * as TxModule from "@/server/db/tx";

/**
 * Runs the real server/db/client.ts, drizzle and server/db/tx.ts on a recording fake of the Neon
 * pool (hooks.mjs swaps the driver). It shows the exact SQL and parameters sent. The behaviour of
 * the role switch on a real Postgres was verified separately, by hand, when this was written.
 */
const MIGRATE_URL = "postgres://savriol_owner:migrate-only@127.0.0.1:5432/savriol";
Object.assign(process.env, dummyEnv, { DATABASE_URL_MIGRATE: MIGRATE_URL });

let tx: typeof TxModule;
let client: typeof ClientModule;

before(async () => {
  client = await import("@/server/db/client");
  tx = await import("@/server/db/tx");
});

beforeEach(() => {
  resetFake();
});

/** A transaction callback that does no I/O of its own. */
const ok = () => Promise.resolve(1);
/** Source with block comments and comment-only lines removed: a doc comment may name a variable it forbids. */
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const norm = (text: string) => text.replace(/\s+/g, " ").trim();
const SET_CONFIG =
  "select set_config('role', $1, true), set_config('app.user_id', $2, true), set_config('app.request_id', $3, true)";

/** Statements of one connection, in order. */
const byClient = () => {
  const groups = new Map<string, Array<{ text: string; values: unknown[] }>>();
  for (const { client: id, text, values } of fake.queries) {
    groups.set(id, [...(groups.get(id) ?? []), { text: norm(text), values }]);
  }
  return groups;
};

describe("pools and clients (server/db/client.ts)", () => {
  it("creates one pool per login role, each capped at 5 connections", () => {
    assert.equal(fake.pools.length, 2);
    assert.deepEqual(fake.pools[0]?.config, { connectionString: dummyEnv.DATABASE_URL, max: 5 });
    assert.deepEqual(fake.pools[1]?.config, { connectionString: dummyEnv.DATABASE_URL_AUTH, max: 5 });
  });

  it("never connects with the migration URL", () => {
    for (const pool of fake.pools) assert.notEqual(pool.config.connectionString, MIGRATE_URL);
    const source = code(readFileSync(new URL("../../server/db/client.ts", import.meta.url), "utf8"));
    assert.ok(!source.includes("DATABASE_URL_MIGRATE"));
  });

  it("gives the Neon driver the ws WebSocket implementation", () => {
    assert.equal(neonConfig.webSocketConstructor, ws);
  });

  it("binds appDb and authDb to their own pools", () => {
    assert.equal(client.appDb.$client, fake.pools[0]);
    assert.equal(client.authDb.$client, fake.pools[1]);
  });

  it("gives authDb exactly the auth tables, and appDb at least those plus whatever tables are added later", () => {
    const auth = ["account", "passkey", "session", "twoFactor", "user", "verification"];
    assert.deepEqual(Object.keys(client.authDb._.schema ?? {}).sort(), auth);
    const appTables = Object.keys(client.appDb._.schema ?? {});
    for (const table of auth) assert.ok(appTables.includes(table), `appDb does not know ${table}`);
  });

  it("survives a hot reload: the module re-evaluates but opens no new pools", async () => {
    // A constant URL, never input: the query string makes Node evaluate the module a second time.
    // eslint-disable-next-line no-unsanitized/method
    const reloaded = (await import(new URL("../../server/db/client.ts?reload=1", import.meta.url).href)) as typeof ClientModule;
    assert.notEqual(reloaded.appDb, client.appDb, "the module should have been evaluated again");
    assert.equal(fake.pools.length, 2);
    assert.equal(reloaded.appDb.$client, fake.pools[0]);
    assert.equal(reloaded.authDb.$client, fake.pools[1]);
  });

  it("handles a pool error by logging a code, never the driver message", async () => {
    const { logSink } = await import("@/server/log/logger");
    const lines: string[] = [];
    const write = mock.method(logSink, "write", (line: string) => lines.push(line));
    try {
      const secret = "password authentication failed for user savriol_app at ep-secret.neon.tech";
      fake.pools[0]?.emit("error", Object.assign(new Error(secret), { code: "28P01" }));
      fake.pools[1]?.emit("error", new Error(secret));
      const logged = lines.map((line) => JSON.parse(line) as { level: number; msg: string; pool: string; code: string });
      assert.deepEqual(
        logged.map(({ level, msg, pool, code }) => ({ level, msg, pool, code })),
        [
          { level: 40, msg: "db_pool_error", pool: "app", code: "28P01" },
          { level: 40, msg: "db_pool_error", pool: "auth", code: "Error" },
        ],
      );
      assert.ok(!lines.join("").includes("ep-secret") && !lines.join("").includes("savriol_app"), "the driver message leaked");
    } finally {
      write.mock.restore();
    }
  });
});

describe("withTx", () => {
  it("runs begin, one set_config statement, the callback's queries, then commit, on one connection", async () => {
    const result = await tx.withTx({ role: "app_admin", userId: "u1", requestId: "r1" }, async (handle) => {
      await handle.execute(sql`select 42`);
      return "done";
    });

    assert.equal(result, "done");
    const groups = byClient();
    assert.equal(groups.size, 1);
    const [statements] = [...groups.values()];
    assert.deepEqual(
      statements?.map((s) => s.text),
      ["begin", SET_CONFIG, "select 42", "commit"],
    );
    assert.equal(fake.released.length, 1);
  });

  it("binds role, userId and requestId as parameters, in that order, and never in the SQL text", async () => {
    await tx.withTx({ role: "app_worker", userId: "user-7", requestId: "req-7" }, ok);
    const setConfig = fake.queries.find((q) => /set_config/.test(q.text));
    assert.ok(setConfig);
    assert.deepEqual(setConfig.values, ["app_worker", "user-7", "req-7"]);
    for (const literal of ["app_worker", "user-7", "req-7"]) assert.ok(!setConfig.text.includes(literal));
  });

  it("defaults userId and requestId to empty strings", async () => {
    await tx.withTx({ role: "app_anon" }, ok);
    assert.deepEqual(fake.queries.find((q) => /set_config/.test(q.text))?.values, ["app_anon", "", ""]);
  });

  it("treats an injection-shaped userId as data", async () => {
    const evil = `x'); drop table notes; --`;
    await tx.withTx({ role: "app_admin", userId: evil, requestId: evil }, ok);
    const setConfig = fake.queries.find((q) => /set_config/.test(q.text));
    assert.ok(setConfig);
    assert.deepEqual(setConfig.values, ["app_admin", evil, evil]);
    assert.ok(!norm(setConfig.text).includes("drop"));
    assert.ok(fake.queries.every((q) => !/drop table/i.test(q.text)));
  });

  const badRoles: unknown[] = ["postgres", "savriol_app", "APP_ADMIN", "app_admin; drop table notes", "", undefined, null, 42, {}];
  for (const role of badRoles) {
    it(`rejects the role ${JSON.stringify(role)} with INTERNAL before touching the database`, async () => {
      let thrown: unknown;
      try {
        await tx.withTx({ role: role as never }, ok);
      } catch (error) {
        thrown = error;
      }
      assert.ok(thrown instanceof AppError);
      assert.equal(thrown.code, "INTERNAL");
      assert.equal(thrown.publicMessage, "Something went wrong.");
      assert.ok(!String(thrown.cause).includes(String(role)) || String(role) === "" || typeof role !== "string");
      assert.equal(fake.queries.length, 0, "no query may run");
      assert.equal(fake.released.length, 0, "no connection may be taken");
    });
  }

  it("rolls back, releases the connection and rethrows the same error when the callback fails", async () => {
    const boom = new Error("boom");
    await assert.rejects(
      tx.withTx({ role: "app_admin", userId: "u1" }, async (handle) => {
        await handle.execute(sql`select 1`);
        throw boom;
      }),
      (error: unknown) => error === boom,
    );
    const [statements] = [...byClient().values()];
    assert.deepEqual(
      statements?.map((s) => s.text),
      ["begin", SET_CONFIG, "select 1", "rollback"],
    );
    assert.equal(fake.released.length, 1);
  });

  it("rolls back without running the callback when set_config fails (for example, the role does not exist)", async () => {
    fake.failOn = /set_config/;
    let called = false;
    await assert.rejects(
      tx.withTx({ role: "app_anon" }, () => {
        called = true;
        return Promise.resolve();
      }),
    );
    assert.equal(called, false);
    const [statements] = [...byClient().values()];
    assert.deepEqual(
      statements?.map((s) => s.text),
      ["begin", SET_CONFIG, "rollback"],
    );
    assert.equal(fake.released.length, 1);
  });

  it("never resets the role or the settings: they are transaction-local, so there is nothing to reset", async () => {
    await tx.withTx({ role: "app_admin", userId: "u1" }, ok);
    await tx.withTx({ role: "app_anon" }, ok).catch(() => undefined);
    await tx.withTx({ role: "app_worker" }, () => Promise.reject(new Error("x"))).catch(() => undefined);
    for (const { text } of fake.queries) assert.ok(!/\b(reset|set\s+(local\s+)?role|set\s+local)\b/i.test(text), text);
  });

  it("keeps concurrent transactions apart: each connection runs its own begin, set_config and commit", async () => {
    fake.delayMs = 3;
    const roles = ["app_anon", "app_admin", "app_worker", "app_admin", "app_anon", "app_worker"] as const;
    await Promise.all(roles.map((role, i) => tx.withTx({ role, userId: `user-${String(i)}` }, async (handle) => { await handle.execute(sql`select 1`); })));

    const groups = byClient();
    assert.equal(groups.size, roles.length);
    const seen = [...groups.values()].map((statements) => {
      const setConfig = statements[1];
      assert.ok(setConfig);
      assert.equal(statements[0]?.text, "begin");
      assert.equal(setConfig.text, SET_CONFIG);
      assert.equal(statements.at(-1)?.text, "commit");
      return `${String(setConfig.values[0])}/${String(setConfig.values[1])}`;
    });
    assert.deepEqual(seen.sort(), roles.map((role, i) => `${role}/user-${String(i)}`).sort());
    assert.equal(fake.released.length, roles.length);
  });
});

describe("appDbForHealth", () => {
  it("runs select 1 and nothing else: no transaction, no role switch", async () => {
    await tx.appDbForHealth();
    assert.deepEqual(
      fake.queries.map((q) => ({ client: q.client, text: norm(q.text) })),
      [{ client: "pool", text: "select 1" }],
    );
  });

  it("rejects when the database does not answer", async () => {
    fake.failOn = /select 1/;
    await assert.rejects(tx.appDbForHealth());
  });
});

describe("module surface and source rules", () => {
  it("exports nothing from tx.ts that can query appDb, other than withTx and appDbForHealth", () => {
    assert.deepEqual(Object.keys(tx).sort(), ["appDbForHealth", "withTx"]);
  });

  it("exports only the two drizzle clients from client.ts, not the pools", () => {
    assert.deepEqual(Object.keys(client).sort(), ["appDb", "authDb"]);
  });

  it("has no sql.raw and no DATABASE_URL_MIGRATE reference in application code", () => {
    const root = new URL("../../", import.meta.url);
    const files = ["server", "app", "lib", "components", "shared"].flatMap((dir) =>
      readdirSync(new URL(`${dir}/`, root), { recursive: true, encoding: "utf8" })
        .filter((name) => /\.(ts|tsx)$/.test(name))
        .map((name) => `${dir}/${name}`),
    );
    assert.ok(files.length > 30);
    for (const file of files) {
      const source = code(readFileSync(new URL(file, root), "utf8"));
      assert.ok(!/\bsql\.raw\b/.test(source), `${file} uses sql.raw`);
      assert.ok(!source.includes("DATABASE_URL_MIGRATE") || file === "env.ts", `${file} references DATABASE_URL_MIGRATE`);
    }
  });
});
