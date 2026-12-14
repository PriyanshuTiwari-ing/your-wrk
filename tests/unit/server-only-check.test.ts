import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkServerOnly, EXEMPT, reachableFrom, toolingEntries } from "../../scripts/check-server-only.mjs";

/**
 * scripts/check-server-only.mjs on small fixture trees, so each rule is shown to fire, and on the real repository.
 */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** Builds a repository from `{ "path": "contents" }`. */
function repo(files: Record<string, string>, scripts: Record<string, string> = {}): string {
  const root = mkdtempSync(path.join(tmpdir(), "server-only-"));
  roots.push(root);
  const all = { "package.json": JSON.stringify({ scripts }), ...files };
  for (const [name, contents] of Object.entries(all)) {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, contents);
  }
  return root;
}

const MARK = 'import "server-only";\n';

describe("the marker", () => {
  it("accepts a file that starts with it, with either quote, with or without a semicolon", () => {
    const root = repo({
      "server/a.ts": MARK + "export const a = 1;\n",
      "server/b.ts": "import 'server-only';\nexport const b = 1;\n",
      "server/c.ts": 'import "server-only"\nexport const c = 1;\n',
    });
    expect(checkServerOnly(root, {})).toEqual({ checked: 3, problems: [] });
  });

  it("looks past leading comments", () => {
    const root = repo({
      "server/a.ts": "// a line comment\n/* a\n block comment */\n/** doc */\n" + MARK,
    });
    expect(checkServerOnly(root, {}).problems).toEqual([]);
  });

  it("rejects a file without it, or with it after another import", () => {
    const root = repo({
      "server/none.ts": "export const x = 1;\n",
      "server/late.ts": 'import { z } from "zod";\n' + MARK,
      "server/ok.ts": MARK,
    });
    const { problems } = checkServerOnly(root, {});
    expect(problems).toHaveLength(2);
    expect(problems.join("\n")).toMatch(/server\/none\.ts: must start with import "server-only"/);
    expect(problems.join("\n")).toMatch(/server\/late\.ts: must start with import "server-only"/);
  });

  it("does not take the marker from a comment or a string", () => {
    const root = repo({ "server/a.ts": '// import "server-only";\nexport const s = \'import "server-only"\';\n' });
    expect(checkServerOnly(root, {}).problems).toHaveLength(1);
  });

  it("checks .tsx and nested files, and ignores declaration files", () => {
    const root = repo({
      "server/deep/er/x.tsx": "export const x = 1;\n",
      "server/types.d.ts": "export type T = 1;\n",
    });
    const { checked, problems } = checkServerOnly(root, {});
    expect(checked).toBe(1);
    expect(problems.join()).toMatch(/server\/deep\/er\/x\.tsx/);
  });
});

describe("exemptions", () => {
  it("allow a file without the marker, when they give a reason", () => {
    const root = repo({ "server/e.ts": "export const e = 1;\n" });
    expect(checkServerOnly(root, { "server/e.ts": "loaded by a config file that runs outside Next" }).problems).toEqual([]);
  });

  it("must give a real reason", () => {
    const root = repo({ "server/e.ts": "export const e = 1;\n" });
    expect(checkServerOnly(root, { "server/e.ts": "todo" }).problems.join()).toMatch(/needs a real reason/);
  });

  it("go stale when the file is gone or now has the marker", () => {
    const root = repo({ "server/e.ts": MARK });
    const reason = "loaded by a config file that runs outside Next";
    expect(checkServerOnly(root, { "server/e.ts": reason, "server/gone.ts": reason }).problems.join("\n")).toMatch(
      /server\/e\.ts: has the marker[\s\S]*server\/gone\.ts: is in EXEMPT but does not exist/,
    );
  });
});

describe("tooling that runs without the server-only context", () => {
  const SCRIPTS = { seed: "tsx scripts/seed.ts", cli: "tsx --conditions=react-server scripts/cli.ts", other: "node scripts/x.mjs" };

  it("finds its entry points: tsx scripts without the condition, and the config files", () => {
    const root = repo({ "scripts/seed.ts": "", "scripts/cli.ts": "", "next.config.ts": "", "drizzle.config.ts": "" }, SCRIPTS);
    expect(toolingEntries(root).map((f) => path.relative(root, f)).sort()).toEqual(["drizzle.config.ts", "next.config.ts", "scripts/seed.ts"]);
  });

  it("flags a marked file that such a script loads, directly or through a re-export", () => {
    const root = repo(
      {
        "scripts/seed.ts": 'import { a } from "../helpers/map";\nconsole.log(a);\n',
        "helpers/map.ts": 'export { rowToProject as a } from "../server/map";\n',
        "server/map.ts": MARK + "export const rowToProject = 1;\n",
      },
      SCRIPTS,
    );
    const { problems } = checkServerOnly(root, {});
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/server\/map\.ts: has the marker but scripts\/seed\.ts .* can load it/);
  });

  it("follows @/ paths, index files and dynamic imports", () => {
    const root = repo(
      { "next.config.ts": 'export default async () => (await import("@/server/dir")).x;\n', "server/dir/index.ts": MARK + "export const x = 1;\n" },
      {},
    );
    expect(checkServerOnly(root, {}).problems.join()).toMatch(/server\/dir\/index\.ts: has the marker but next\.config\.ts/);
  });

  it("does not flag a script run with --conditions=react-server", () => {
    const root = repo({ "scripts/cli.ts": 'import "../server/x";\n', "server/x.ts": MARK }, { cli: SCRIPTS.cli });
    expect(checkServerOnly(root, {}).problems).toEqual([]);
  });

  it("ignores type-only imports and commented-out imports, which never load the module", () => {
    const root = repo(
      {
        "scripts/seed.ts":
          'import type { T } from "../server/x";\nexport type { T } from "../server/x";\n// import { y } from "../server/x";\n/* import "../server/x"; */\n',
        "server/x.ts": MARK + "export type T = 1;\n",
      },
      SCRIPTS,
    );
    expect(checkServerOnly(root, {}).problems).toEqual([]);
  });

  it("does flag an inline `type` specifier mixed with a runtime one", () => {
    const root = repo(
      { "scripts/seed.ts": 'import { type T, y } from "../server/x";\n', "server/x.ts": MARK + "export type T = 1;\nexport const y = 1;\n" },
      SCRIPTS,
    );
    expect(checkServerOnly(root, {}).problems).toHaveLength(1);
  });

  it("does not flag an exempt file", () => {
    const root = repo({ "scripts/seed.ts": 'import "../server/x";\n', "server/x.ts": "export const x = 1;\n" }, SCRIPTS);
    expect(checkServerOnly(root, { "server/x.ts": "loaded by a script run with plain tsx" }).problems).toEqual([]);
    expect([...reachableFrom(root, toolingEntries(root)).keys()].map((f) => path.relative(root, f)).sort()).toEqual(["scripts/seed.ts", "server/x.ts"]);
  });
});

describe("this repository", () => {
  const root = path.join(import.meta.dirname, "../..");

  it("passes", () => {
    const { checked, problems } = checkServerOnly(root);
    expect(problems).toEqual([]);
    expect(checked).toBeGreaterThan(50);
  });

  it("exempts only files that really cannot take the marker, each with a stated reason", () => {
    expect(Object.keys(EXEMPT).length).toBeLessThanOrEqual(15);
    for (const [file, reason] of Object.entries(EXEMPT)) expect(reason.length, file).toBeGreaterThan(30);
  });
});
