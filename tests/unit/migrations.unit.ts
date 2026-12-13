import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, describe, it } from "node:test";
import { readMigrationFiles } from "drizzle-orm/migrator";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

// A recognisable password, so a test can prove no message ever echoes the connection string.
const OWNER = "postgres://savriol_owner:OWNER-PASSWORD-SENTINEL@ep-cool-123456.us-east-2.aws.neon.tech/savriol?sslmode=require";
const OTHER_OWNER = "postgres://neondb_owner:OTHER-PASSWORD@ep-other-654321.us-east-2.aws.neon.tech/savriol";

const scratch = mkdtempSync(join(tmpdir(), "savriol-drizzle-"));
after(() => {
  rmSync(scratch, { recursive: true, force: true });
});

/** Loads drizzle.config.ts in a fresh Node process, so each test controls the environment exactly. */
function loadConfig(env: Record<string, string>, cwd = scratch) {
  const code =
    'import(process.argv[1]).then((m) => console.log(JSON.stringify(m.default))).catch((e) => { console.error(e.message); process.exit(3); });';
  const result = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", code, pathToFileURL(join(root, "drizzle.config.ts")).href],
    { cwd, env: { NODE_ENV: "test", PATH: process.env["PATH"] ?? "", ...env }, encoding: "utf8" },
  );
  return { status: result.status, stdout: result.stdout.trim(), stderr: result.stderr.trim(), all: `${result.stdout}${result.stderr}` };
}

describe("drizzle.config.ts", () => {
  it("describes the schema, output folder and options, with the owner URL as the credentials", () => {
    const { status, stdout } = loadConfig({ DATABASE_URL_MIGRATE: OWNER });
    assert.equal(status, 0);
    assert.deepEqual(JSON.parse(stdout), {
      dialect: "postgresql",
      schema: "./server/db/schema/index.ts",
      out: "./drizzle",
      dbCredentials: { url: OWNER },
      strict: true,
      verbose: true,
    });
  });

  it("points at files and folders that exist", () => {
    assert.ok(existsSync(join(root, "server/db/schema/index.ts")));
    assert.ok(existsSync(join(root, "drizzle/README.md")));
    assert.ok(existsSync(join(root, "drizzle/meta/_journal.json")));
  });

  for (const [label, env] of [["missing", {}], ["blank", { DATABASE_URL_MIGRATE: "" }]] as const) {
    it(`fails with a clear message when DATABASE_URL_MIGRATE is ${label}`, () => {
      const { status, stderr } = loadConfig(env);
      assert.equal(status, 3);
      assert.match(stderr, /^DATABASE_URL_MIGRATE is not set\./);
      assert.match(stderr, /\.env\.local/);
    });
  }

  const rejected: Array<[string, string, RegExp]> = [
    ["a value that is not a URL", "SENTINEL-secret-not-a-url", /not a valid URL/],
    ["a non-Postgres scheme", "mysql://savriol_owner:SENTINEL@db.example.com/savriol", /must start with postgresql:\/\//],
    ["a pooled Neon endpoint", "postgres://savriol_owner:SENTINEL@ep-cool-123456-pooler.us-east-2.aws.neon.tech/savriol", /pooled endpoint/],
    ["a pooled host at the end of the name", "postgres://savriol_owner:SENTINEL@db-pooler/savriol", /pooled endpoint/],
    ["the application login role", "postgres://savriol_app:SENTINEL@ep-cool-123456.us-east-2.aws.neon.tech/savriol", /application login role/],
    ["the auth login role", "postgres://savriol_auth:SENTINEL@ep-cool-123456.us-east-2.aws.neon.tech/savriol", /application login role/],
    ["an application role written percent-encoded", "postgres://savriol%5Fapp:SENTINEL@ep-cool-123456.us-east-2.aws.neon.tech/savriol", /application login role/],
  ];
  for (const [label, value, message] of rejected) {
    it(`rejects ${label}, and no message contains the value`, () => {
      const { status, all } = loadConfig({ DATABASE_URL_MIGRATE: value });
      assert.equal(status, 3);
      assert.match(all, message);
      assert.ok(!all.includes("SENTINEL"), "the error leaked part of the connection string");
    });
  }

  it("accepts any other owner role name, and a host that only contains the word pooler", () => {
    assert.equal(loadConfig({ DATABASE_URL_MIGRATE: OTHER_OWNER }).status, 0);
    assert.equal(loadConfig({ DATABASE_URL_MIGRATE: "postgresql://savriol_owner:pw@ep-pooler-test-1.neon.tech/savriol" }).status, 0);
  });

  it("reads .env.local from the working directory, and a variable set in the shell wins over it", () => {
    const dir = mkdtempSync(join(scratch, "env-"));
    writeFileSync(join(dir, ".env.local"), `DATABASE_URL_MIGRATE=${OWNER}\n`);
    const fromFile = loadConfig({}, dir);
    assert.equal(fromFile.status, 0);
    assert.equal((JSON.parse(fromFile.stdout) as { dbCredentials: { url: string } }).dbCredentials.url, OWNER);

    const fromShell = loadConfig({ DATABASE_URL_MIGRATE: OTHER_OWNER }, dir);
    assert.equal((JSON.parse(fromShell.stdout) as { dbCredentials: { url: string } }).dbCredentials.url, OTHER_OWNER);
  });

  it("does not import env.ts or server-only, which drizzle-kit cannot use", () => {
    const source = read("drizzle.config.ts").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/from\s+["'](@\/env|\.\/env|server-only)/.test(source));
    assert.ok(!/import\s+["']server-only["']/.test(source));
  });
});

describe("drizzle-kit on the real folder", () => {
  const kit = (args: string[], env: Record<string, string>, cwd = root) =>
    spawnSync(process.execPath, [join(root, "node_modules/drizzle-kit/bin.cjs"), ...args], {
      cwd,
      env: { NODE_ENV: "test", PATH: process.env["PATH"] ?? "", ...env },
      encoding: "utf8",
    });

  it("check passes on the committed migrations, makes no connection, and changes nothing", () => {
    const before = readdirSync(join(root, "drizzle"), { recursive: true, encoding: "utf8" }).sort();
    const result = kit(["check"], { DATABASE_URL_MIGRATE: OWNER });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /Everything's fine/);
    assert.deepEqual(readdirSync(join(root, "drizzle"), { recursive: true, encoding: "utf8" }).sort(), before);
  });

  it("the CLI shows the missing-variable message and nothing like a stack trace", () => {
    // From a scratch directory, so a developer's own .env.local cannot supply the value.
    const result = kit(["check", `--config=${join(root, "drizzle.config.ts")}`], {}, scratch);
    assert.equal(result.status, 1);
    assert.match(result.stdout + result.stderr, /DATABASE_URL_MIGRATE is not set\./);
    assert.ok(!/\bat\s.+\(.+:\d+:\d+\)/.test(result.stdout + result.stderr), "a stack trace was printed");
  });
});

/** Problems with one migration's SQL: things that must never be in a migration here. */
function migrationProblems(sql: string): string[] {
  const found: string[] = [];
  if (/\bCONCURRENTLY\b/i.test(sql)) found.push("CONCURRENTLY cannot run inside the migrator's transaction");
  if (/^\s*VACUUM\b/im.test(sql)) found.push("VACUUM cannot run inside a transaction");
  if (/\bPASSWORD\s+'/i.test(sql)) found.push("a password in a migration");
  return found;
}

describe("migrations folder invariants", () => {
  type Journal = { version: string; dialect: string; entries: Array<{ idx: number; version: string; when: number; tag: string; breakpoints: boolean }> };
  const journal = JSON.parse(read("drizzle/meta/_journal.json")) as Journal;

  it("has a journal for the Postgres dialect", () => {
    assert.equal(journal.dialect, "postgresql");
    assert.ok(Array.isArray(journal.entries));
  });

  it("numbers entries from 0 with matching tags, and their timestamps strictly increase", () => {
    journal.entries.forEach((entry, index) => {
      assert.equal(entry.idx, index);
      assert.match(entry.tag, /^\d{4}_[a-z0-9_]+$/);
      assert.equal(Number(entry.tag.slice(0, 4)), index, `${entry.tag} is out of order`);
      assert.ok(Number.isInteger(entry.when));
      assert.equal(entry.breakpoints, true);
    });
    // The migrator skips any migration whose timestamp is not later than the last one applied.
    for (let i = 1; i < journal.entries.length; i++) {
      assert.ok((journal.entries[i]?.when ?? 0) > (journal.entries[i - 1]?.when ?? 0), "timestamps must strictly increase");
    }
  });

  it("has an SQL file and a snapshot for every entry, and no file the journal does not list", () => {
    for (const { tag } of journal.entries) {
      assert.ok(existsSync(join(root, `drizzle/${tag}.sql`)), `${tag}.sql is missing`);
      const snapshot = join(root, `drizzle/meta/${tag.slice(0, 4)}_snapshot.json`);
      assert.ok(existsSync(snapshot), `snapshot for ${tag} is missing`);
      JSON.parse(readFileSync(snapshot, "utf8"));
    }
    const listed = journal.entries.map(({ tag }) => `${tag}.sql`).sort();
    const present = readdirSync(join(root, "drizzle")).filter((name) => name.endsWith(".sql")).sort();
    assert.deepEqual(present, listed);
  });

  it("lets the migrator read the whole folder, in journal order", () => {
    const migrations = readMigrationFiles({ migrationsFolder: join(root, "drizzle") });
    assert.deepEqual(
      migrations.map((migration) => migration.folderMillis),
      journal.entries.map((entry) => entry.when),
    );
  });

  it("contains no migration with a statement or secret that is not allowed", () => {
    for (const { tag } of journal.entries) {
      assert.deepEqual(migrationProblems(read(`drizzle/${tag}.sql`)), [], tag);
    }
  });

  it("detects what it is meant to detect (so the check above is not vacuous)", () => {
    assert.equal(migrationProblems('CREATE INDEX CONCURRENTLY "i" ON "t" ("c");').length, 1);
    assert.equal(migrationProblems("VACUUM FULL t;").length, 1);
    assert.equal(migrationProblems("CREATE ROLE app LOGIN PASSWORD 'hunter2';").length, 1);
    assert.equal(migrationProblems("ALTER ROLE app WITH ENCRYPTED PASSWORD 'hunter2';").length, 1);
    assert.deepEqual(migrationProblems('CREATE TABLE "t" ("id" uuid PRIMARY KEY);\n--> statement-breakpoint\nCREATE ROLE app NOLOGIN;'), []);
  });
});

/** Imports that a schema file may not have: drizzle-kit loads it outside Next.js. */
function schemaImportProblems(source: string): string[] {
  const found: string[] = [];
  for (const [, specifier = ""] of source.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)) {
    const allowed = specifier === "drizzle-orm" || specifier.startsWith("drizzle-orm/") || specifier.startsWith("./") || specifier.startsWith("../");
    if (!allowed) found.push(specifier);
  }
  return found;
}

describe("schema files (server/db/schema)", () => {
  it("import only drizzle-orm and each other, with relative paths", () => {
    const files = readdirSync(join(root, "server/db/schema"), { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts"));
    assert.ok(files.length >= 1);
    for (const file of files) assert.deepEqual(schemaImportProblems(read(`server/db/schema/${file}`)), [], file);
  });

  it("flags the imports that do not work under drizzle-kit (so the check above is not vacuous)", () => {
    assert.deepEqual(schemaImportProblems('import "server-only";\nimport { x } from "@/env";\nimport { y } from "next/cache";'), ["server-only", "@/env", "next/cache"]);
    assert.deepEqual(schemaImportProblems('import { pgTable } from "drizzle-orm/pg-core";\nexport * from "./things";\nimport { a } from "../shared";'), []);
  });
});

describe("migration docs", () => {
  const docs = read("docs/backend/MIGRATIONS.md");
  const readme = read("drizzle/README.md");

  it("state the four rules", () => {
    assert.match(docs, /###\s+1\.\s+Forward-only/);
    assert.match(docs, /###\s+2\.\s+Expand, migrate the code, contract/);
    assert.match(docs, /###\s+3\.\s+Every migration is reviewed as SQL before it is applied/);
    assert.match(docs, /###\s+4\.\s+Apply to a Neon branch first/);
  });

  it("tell people never to hand-edit generated files, and how to write a custom migration", () => {
    assert.match(readme, /never hand-edited/i);
    assert.ok(readme.includes("npx drizzle-kit generate --custom --name <name>"));
  });

  it("describe the migrator the way it behaves: immutable applied files, increasing timestamps, one transaction", () => {
    assert.match(docs, /Applied migrations are immutable/);
    assert.match(docs, /Timestamps must keep increasing/);
    assert.match(docs, /single transaction/);
  });
});
