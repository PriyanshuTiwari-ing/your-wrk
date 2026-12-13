import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";

Object.assign(process.env, dummyEnv);

/** [old path, new path]: the record of step 0.7. `docs/backend/AUDIT.md` must list every pair. */
const MOVES: Array<[string, string]> = [
  ["lib/redis.ts", "server/db/redis.ts"],
  ["lib/security/client-key.ts", "server/security/client-key.ts"],
  ["lib/security/rate-limit.ts", "server/security/rate-limit.ts"],
  ["lib/security/request.ts", "server/security/request.ts"],
  ["lib/security/csp.ts", "server/security/csp.ts"],
  ["lib/security/headers.ts", "server/security/headers.ts"],
  ["lib/contact/escape-html.ts", "server/email/escape-html.ts"],
  ["lib/contact/send.ts", "server/email/send-contact.ts"],
  ["lib/contact/schema.ts", "server/validators/contact.ts"],
  ["lib/telemetry/collect.ts", "server/services/telemetry/collect.ts"],
  ["lib/telemetry/salt.ts", "server/services/telemetry/salt.ts"],
  ["lib/telemetry/server-timing.ts", "server/services/telemetry/server-timing.ts"],
];

/** Shims removed in 2.17: nothing imported the old path any more. The old file must stay gone. */
const REMOVED = new Set(["lib/security/csp.ts", "lib/security/headers.ts", "lib/contact/escape-html.ts"]);

/** Loaded by next.config.ts in plain Node, where `import "server-only"` would throw. */
const NO_SERVER_ONLY = new Set(["server/security/csp.ts", "server/security/headers.ts"]);

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const strip = (path: string) => path.replace(/\.ts$/, "");

describe("compatibility shims (old path re-exports the new one)", () => {
  for (const [oldPath, newPath] of MOVES.filter(([oldPath]) => !REMOVED.has(oldPath))) {
    it(`${oldPath} is a one-line re-export of ${newPath}`, async () => {
      assert.equal(read(oldPath).trim(), `export * from "@/${strip(newPath)}";`);

      // The paths come only from the constant MOVES list above, never from input.
      // eslint-disable-next-line no-unsanitized/method
      const oldModule = (await import(`@/${strip(oldPath)}`)) as Record<string, unknown>;
      // eslint-disable-next-line no-unsanitized/method
      const newModule = (await import(`@/${strip(newPath)}`)) as Record<string, unknown>;
      const names = Object.keys(newModule);
      assert.ok(names.length > 0, "the module exports nothing");
      assert.deepEqual(Object.keys(oldModule).sort(), [...names].sort());
      for (const name of names) assert.equal(oldModule[name], newModule[name], `${name} differs through the shim`);
    });
  }
});

describe("removed shims", () => {
  for (const [oldPath, newPath] of MOVES.filter(([oldPath]) => REMOVED.has(oldPath))) {
    it(`${oldPath} is gone and ${newPath} exists`, () => {
      assert.equal(existsSync(new URL(`../../${oldPath}`, import.meta.url)), false);
      assert.equal(existsSync(new URL(`../../${newPath}`, import.meta.url)), true);
    });
  }
});

describe("moved files", () => {
  for (const [, newPath] of MOVES) {
    if (NO_SERVER_ONLY.has(newPath)) {
      it(`${newPath} has no server-only import (next.config.ts loads it in plain Node)`, () => {
        assert.ok(!read(newPath).includes('"server-only"'));
      });
    } else {
      it(`${newPath} starts with server-only, or imports it near the top`, () => {
        const head = read(newPath).split("\n").slice(0, 3).join("\n");
        assert.match(head, /^import "server-only";$/m);
      });
    }
  }

  it("next.config.ts imports csp and headers by relative path, not through an alias or a shim", () => {
    const config = read("next.config.ts");
    assert.match(config, /from "\.\/server\/security\/csp"/);
    assert.match(config, /from "\.\/server\/security\/headers"/);
    assert.ok(!config.includes('"@/'), "next.config.ts cannot use the @/ alias");
  });

  it("no file under server/ reads process.env", () => {
    for (const [, newPath] of MOVES) assert.ok(!/process\.env/.test(read(newPath)), `${newPath} reads process.env`);
    for (const file of ["server/errors.ts", "server/result.ts"]) assert.ok(!/process\.env/.test(read(file)), file);
  });
});

describe("docs/backend/AUDIT.md", () => {
  it('lists every move under "Moves"', () => {
    const audit = read("docs/backend/AUDIT.md");
    const moves = audit.slice(audit.indexOf("## Moves"));
    for (const [oldPath, newPath] of MOVES) {
      assert.ok(moves.includes(`\`${oldPath}\``), `${oldPath} is missing from the Moves table`);
      assert.ok(moves.includes(`\`${newPath}\``), `${newPath} is missing from the Moves table`);
    }
  });
});
