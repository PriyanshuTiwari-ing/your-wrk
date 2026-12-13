import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

type Manifest = {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  scripts: Record<string, string>;
};

const root = (path: string) => new URL(`../../${path}`, import.meta.url);
const manifest = JSON.parse(readFileSync(root("package.json"), "utf8")) as Manifest;
const audit = readFileSync(root("docs/backend/AUDIT.md"), "utf8");
const pinnedSection = audit.slice(audit.indexOf("## Pinned versions"));

/** Step 1.1: package -> [pinned version, where it lives]. docs/backend/AUDIT.md must show the same table. */
const PINS: Array<[string, string, "dependencies" | "devDependencies"]> = [
  ["drizzle-orm", "0.45.4", "dependencies"],
  ["drizzle-kit", "0.31.11", "devDependencies"],
  ["@neondatabase/serverless", "1.2.2", "dependencies"],
  ["ws", "8.23.2", "dependencies"],
  ["bufferutil", "4.2.0", "dependencies"],
  ["@types/ws", "8.18.2", "devDependencies"],
  ["pg", "8.23.1", "dependencies"],
  ["@types/pg", "8.23.1", "devDependencies"],
  // Added in step 1.4.
  ["better-auth", "1.7.30", "dependencies"],
  ["@better-auth/passkey", "1.7.30", "dependencies"],
];

describe("database tooling pins (step 1.1)", () => {
  for (const [name, version, kind] of PINS) {
    it(`${name} is pinned to exactly ${version} in ${kind}`, () => {
      assert.equal(manifest[kind][name], version);
      const other = kind === "dependencies" ? "devDependencies" : "dependencies";
      assert.equal(manifest[other][name], undefined, `${name} must not appear in ${other} too`);
    });

    it(`${name} is a stable release, with no range operator`, () => {
      assert.match(version, /^\d+\.\d+\.\d+$/);
    });

    it(`${name} installed in node_modules matches the pin, so the lockfile has not drifted`, () => {
      const installed = JSON.parse(readFileSync(root(`node_modules/${name}/package.json`), "utf8")) as { version: string };
      assert.equal(installed.version, version);
    });

    it(`${name} ${version} is listed in AUDIT.md under "Pinned versions"`, () => {
      assert.ok(new RegExp(`\\| \`${name.replace(/[/@]/g, "\\$&")}\` \\| ${version.replace(/\./g, "\\.")} \\|`).test(pinnedSection));
    });
  }

  it("has the five db scripts exactly as the plan specifies", () => {
    assert.deepEqual(
      {
        "db:generate": manifest.scripts["db:generate"],
        "db:migrate": manifest.scripts["db:migrate"],
        "db:check": manifest.scripts["db:check"],
        "db:seed": manifest.scripts["db:seed"],
        "db:studio": manifest.scripts["db:studio"],
      },
      {
        "db:generate": "drizzle-kit generate",
        "db:migrate": "tsx scripts/db-migrate.ts",
        "db:check": "drizzle-kit check",
        "db:seed": "tsx scripts/db-seed.ts",
        "db:studio": "drizzle-kit studio",
      },
    );
  });

  it("records the known esbuild advisory and why drizzle-orm is on 0.x", () => {
    assert.ok(pinnedSection.includes("GHSA-67mh-4wv8-2f99"));
    assert.ok(pinnedSection.includes("1.0.0-rc.6"));
  });
});
