import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, it } from "node:test";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getAuthTables } from "better-auth/db";
import { admin } from "better-auth/plugins/admin";
import { twoFactor } from "better-auth/plugins/two-factor";
import { passkey } from "@better-auth/passkey";
import { is } from "drizzle-orm";
import { PgDialect, PgTable, getTableConfig, pgTable, text, type PgColumn } from "drizzle-orm/pg-core";
import * as schema from "@/server/db/schema/auth";
import { USER_ROLES } from "@/server/db/schema/auth";

/**
 * Better Auth's own schema check only verifies that tables and columns EXIST (found by experiment:
 * a changed type, a dropped NOT NULL, a dropped UNIQUE or a missing index all pass it). Everything
 * else the app depends on is checked here, against the library's own definition of its tables
 * (getAuthTables, with the admin, two-factor and passkey plugins) and against the requirements of
 * step 1.4.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const options = {
  baseURL: "http://localhost:3000",
  secret: "a-long-random-looking-secret-for-the-unit-tests-0123456789",
  emailAndPassword: { enabled: true },
  plugins: [admin(), twoFactor(), passkey()],
};
const expected = getAuthTables(options);

/** The generator's own rule for turning a field name into a column name. */
const snake = (name: string) =>
  name.replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2").replace(/([a-z\d])([A-Z])/g, "$1_$2").toLowerCase();

const tables: Record<string, PgTable> = {
  user: schema.user,
  session: schema.session,
  account: schema.account,
  verification: schema.verification,
  twoFactor: schema.twoFactor,
  passkey: schema.passkey,
};
const COLUMN_TYPE: Record<string, string> = { string: "PgText", boolean: "PgBoolean", date: "PgTimestamp", number: "PgInteger" };

/** Where this schema is deliberately different from the library's output. See the header of auth.ts. */
const DELIBERATE: Record<string, string> = { "user.role": "NOT NULL with default 'user' and a check, as step 1.4 requires" };

const columnsOf = (table: PgTable) => Object.fromEntries(getTableConfig(table).columns.map((column) => [column.name, column]));

describe("auth tables match Better Auth's own definition", () => {
  it("has exactly the tables the library needs, with the library's keys", () => {
    assert.deepEqual(
      Object.keys(expected).sort(),
      ["account", "passkey", "session", "twoFactor", "user", "verification"],
    );
    const exported = Object.entries(schema).flatMap(([key, value]) => (is(value, PgTable) ? [key] : []));
    assert.deepEqual(exported.sort(), Object.keys(expected).sort());
  });

  for (const [key, definition] of Object.entries(expected)) {
    describe(key, () => {
      const table = tables[key];
      assert.ok(table, `no table exported for ${key}`);
      const config = getTableConfig(table);
      const byName = columnsOf(table);

      it(`is named ${snake(definition.modelName)} and has a text primary key id`, () => {
        assert.equal(config.name, snake(definition.modelName));
        const id = byName["id"];
        assert.ok(id);
        assert.equal(id.columnType, "PgText");
        assert.equal(id.primary, true);
      });

      it("has the library's fields and no others, under the library's property names", () => {
        const wanted = Object.keys(definition.fields).map(snake).sort();
        assert.deepEqual(Object.keys(byName).filter((name) => name !== "id").sort(), wanted);
        for (const field of Object.keys(definition.fields)) {
          const property: PgColumn | undefined = (table as unknown as Record<string, PgColumn | undefined>)[field];
          assert.ok(property, `property ${field} is missing`);
          assert.equal(property.name, snake(field), `${field} is stored in the wrong column`);
        }
      });

      for (const [field, field_] of Object.entries(definition.fields)) {
        const column = byName[snake(field)];
        const where = `${key}.${field}`;

        it(`${where}: type`, () => {
          assert.ok(column);
          assert.equal(column.columnType, COLUMN_TYPE[String(field_.type)], `unexpected library type ${String(field_.type)}`);
        });

        it(`${where}: nullability`, () => {
          assert.ok(column);
          if (where in DELIBERATE) {
            assert.equal(column.notNull, true, DELIBERATE[where]);
          } else {
            assert.equal(column.notNull, field_.required === true);
          }
        });

        if (field_.unique) {
          it(`${where}: unique`, () => {
            assert.ok(column);
            assert.equal(column.isUnique, true);
          });
        }

        if (typeof field_.defaultValue === "boolean" || typeof field_.defaultValue === "number") {
          it(`${where}: default ${String(field_.defaultValue)}`, () => {
            assert.ok(column);
            assert.equal(column.hasDefault, true);
            assert.equal(column.default, field_.defaultValue);
          });
        } else if (typeof field_.defaultValue === "function") {
          it(`${where}: defaults to now()`, () => {
            assert.ok(column);
            assert.equal(column.hasDefault, true);
          });
        }

        if (field_.index) {
          it(`${where}: has an index`, () => {
            assert.ok(column);
            const covered = config.indexes.some(({ config: index }) => index.columns.length === 1 && index.columns.some((c) => "name" in c && c.name === column.name));
            assert.ok(covered, `no index on ${column.name}`);
          });
        }

        const reference = field_.references;
        if (reference) {
          it(`${where}: references ${reference.model}.${reference.field} and cascades on delete`, () => {
            assert.ok(column);
            const foreign = config.foreignKeys.find((fk) => fk.reference().columns.some((c) => c.name === column.name));
            assert.ok(foreign, "no foreign key");
            const target = foreign.reference();
            assert.equal(getTableConfig(target.foreignTable).name, snake(reference.model));
            assert.deepEqual(target.foreignColumns.map((c) => c.name), [reference.field]);
            // Stricter than the library asks for twoFactor and passkey: auth data belongs to the user.
            assert.equal(foreign.onDelete, "cascade");
          });
        }
      }
    });
  }
});

describe("step 1.4 requirements", () => {
  const user = getTableConfig(schema.user);
  const session = getTableConfig(schema.session);

  it("every id is text", () => {
    for (const table of Object.values(tables)) assert.equal(columnsOf(table)["id"]?.columnType, "PgText");
  });

  it("every timestamp is timestamptz, never a plain timestamp", () => {
    let count = 0;
    for (const table of Object.values(tables)) {
      for (const column of getTableConfig(table).columns) {
        if (column.columnType !== "PgTimestamp") continue;
        count++;
        assert.equal((column as unknown as { withTimezone: boolean }).withTimezone, true, `${getTableConfig(table).name}.${column.name}`);
      }
    }
    assert.equal(count, 15);
  });

  it("user.email is unique and session.token is unique", () => {
    assert.equal(columnsOf(schema.user)["email"]?.isUnique, true);
    assert.equal(columnsOf(schema.session)["token"]?.isUnique, true);
  });

  it("session has an index on user_id", () => {
    assert.ok(session.indexes.some(({ config }) => config.columns.length === 1 && config.columns.some((c) => "name" in c && c.name === "user_id")));
  });

  it("user.role is text NOT NULL, defaults to 'user', and is limited to user and admin by a check", () => {
    const role = columnsOf(schema.user)["role"];
    assert.ok(role);
    assert.equal(role.columnType, "PgText");
    assert.equal(role.notNull, true);
    assert.equal(role.default, "user");

    assert.deepEqual([...USER_ROLES], ["user", "admin"]);
    const check = user.checks.find((c) => c.name === "user_role_check");
    assert.ok(check, "the check constraint is missing");
    const rendered = new PgDialect().sqlToQuery(check.value).sql;
    for (const value of USER_ROLES) assert.ok(rendered.includes(`'${value}'`), rendered);
    assert.ok(!/\bor\b/i.test(rendered));
  });

  it("only user.role differs from the library, and it is listed as deliberate", () => {
    assert.deepEqual(Object.keys(DELIBERATE), ["user.role"]);
  });
});

describe("Better Auth's own schema check", () => {
  const check = async (schemaToCheck: Record<string, unknown>) => {
    const auth = betterAuth({ ...options, database: drizzleAdapter({}, { provider: "pg", schema: schemaToCheck }) });
    const context = await auth.$context;
    await context.explicitSchemaCheck?.();
  };

  it("accepts this schema", async () => {
    await check(schema);
  });

  it("rejects a schema with a missing column (so the check above is not vacuous)", async () => {
    const broken = { ...schema, session: pgTable("session", { id: text("id").primaryKey() }) };
    await assert.rejects(check(broken), /Drizzle schema mismatch/);
  });
});

describe("the migration that creates them (drizzle/0000_auth_tables.sql)", () => {
  const journal = JSON.parse(readFileSync(join(root, "drizzle/meta/_journal.json"), "utf8")) as { entries: Array<{ tag: string }> };
  const sql = readFileSync(join(root, "drizzle/0000_auth_tables.sql"), "utf8");
  const statements = sql.split("--> statement-breakpoint").map((statement) => statement.trim()).filter(Boolean);

  it("is the first migration", () => {
    assert.equal(journal.entries[0]?.tag, "0000_auth_tables");
  });

  it("creates only the auth tables, their foreign keys and their indexes, and nothing else", () => {
    const created: string[] = [];
    for (const statement of statements) {
      const table = /^CREATE TABLE "(\w+)"/.exec(statement);
      if (table?.[1]) created.push(table[1]);
      else
        assert.match(
          statement,
          /^(ALTER TABLE "\w+" ADD CONSTRAINT "\w+" FOREIGN KEY .+;|CREATE INDEX "\w+" ON "\w+" USING btree \("\w+"\);)$/,
          `unexpected statement: ${statement.slice(0, 80)}`,
        );
    }
    assert.deepEqual(created.sort(), ["account", "passkey", "session", "two_factor", "user", "verification"]);
  });

  it("uses only timestamptz, and never drops, truncates or rewrites data", () => {
    assert.ok(!/timestamp(?! with time zone)/i.test(sql));
    assert.ok(!/\bDROP\b/i.test(sql));
    // Only at the start of a statement: "ON DELETE cascade ON UPDATE no action" is part of a foreign key.
    for (const statement of statements) assert.ok(!/^(TRUNCATE|DELETE|UPDATE|INSERT)\b/i.test(statement), statement.slice(0, 60));
  });

  it("contains the unique, check and default the step requires", () => {
    assert.match(sql, /CONSTRAINT "user_email_unique" UNIQUE\("email"\)/);
    assert.match(sql, /CONSTRAINT "session_token_unique" UNIQUE\("token"\)/);
    assert.match(sql, /"role" text DEFAULT 'user' NOT NULL/);
    assert.match(sql, /CONSTRAINT "user_role_check" CHECK \("user"\."role" in \('user', 'admin'\)\)/);
    assert.match(sql, /CREATE INDEX "session_userId_idx" ON "session" USING btree \("user_id"\)/);
  });
});

describe("the schema and the committed migrations agree", () => {
  const scratch = mkdtempSync(join(tmpdir(), "savriol-drift-"));
  after(() => {
    rmSync(scratch, { recursive: true, force: true });
  });

  it("drizzle-kit generate finds nothing to add", () => {
    // Works on a copy, so a mismatch cannot write into the repository. --out must be relative:
    // drizzle-kit prefixes "./" to it when it reads the snapshots back.
    const copy = join(scratch, "drizzle");
    cpSync(join(root, "drizzle"), copy, { recursive: true });
    const before = readdirSync(copy, { recursive: true, encoding: "utf8" }).sort();

    const result = spawnSync(
      process.execPath,
      [join(root, "node_modules/drizzle-kit/bin.cjs"), "generate", "--dialect=postgresql", "--schema=./server/db/schema/index.ts", `--out=${relative(root, copy)}`],
      { cwd: root, env: { NODE_ENV: "test", PATH: process.env["PATH"] ?? "" }, encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /No schema changes, nothing to migrate/, "the schema changed without a new migration: run npm run db:generate");
    assert.deepEqual(readdirSync(copy, { recursive: true, encoding: "utf8" }).sort(), before);
    assert.ok(existsSync(join(copy, "0000_auth_tables.sql")));
  });
});
