import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { ESLint } from "eslint";

/**
 * The database layer's two "never" rules are enforced by ESLint, so these tests lock the
 * enforcement in: appDb may be imported only by server/db/tx.ts, and withTx callbacks make no
 * network calls. Type-aware linting needs the file to exist in the TypeScript project, so each
 * snippet is linted *as* an existing file of the kind under test; the rules apply by path.
 */
const eslint = new ESLint({ cwd: fileURLToPath(new URL("../../", import.meta.url)) });

const SERVER_FILE = "server/errors.ts"; // an ordinary server file: no exemptions
const TX_FILE = "server/db/tx.ts"; // the one allowed importer of appDb
const TEST_FILE = "tests/unit/pins.unit.ts"; // tests of the db layer may import it too

/** Rule ids reported for `code` when linted as `asFile`. Fails on a parse error. */
async function reported(asFile: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: asFile });
  assert.ok(result, "no lint result");
  assert.ok(result.messages.every((message) => !message.fatal), result.messages.map((m) => m.message).join("; "));
  return result.messages.flatMap((message) => (message.ruleId ? [message.ruleId] : []));
}

describe("appDb is importable only by server/db/tx.ts", () => {
  const forbidden: Array<[string, string]> = [
    ["a named import", 'import { appDb } from "@/server/db/client";\nexport const x = appDb;\n'],
    ["an aliased import", 'import { appDb as db } from "@/server/db/client";\nexport const x = db;\n'],
    ["a namespace import", 'import * as client from "@/server/db/client";\nexport const x = client.appDb;\n'],
    ["a relative import", 'import { appDb } from "../db/client";\nexport const x = appDb;\n'],
    ["a deep relative import", 'import { appDb } from "../../server/db/client";\nexport const x = appDb;\n'],
    ["a same-folder import", 'import { appDb } from "./client";\nexport const x = appDb;\n'],
    ["a named re-export", 'export { appDb } from "@/server/db/client";\n'],
    ["export *", 'export * from "@/server/db/client";\n'],
  ];
  for (const [label, code] of forbidden) {
    it(`rejects ${label} in ordinary server code`, async () => {
      assert.ok((await reported(SERVER_FILE, code)).includes("no-restricted-imports"));
    });
  }

  it("allows authDb, which Better Auth needs", async () => {
    const code = 'import { authDb } from "@/server/db/client";\nexport const x = authDb;\n';
    assert.ok(!(await reported(SERVER_FILE, code)).includes("no-restricted-imports"));
  });

  it("allows server/db/tx.ts to import appDb", async () => {
    const code = 'import { appDb } from "@/server/db/client";\nexport const x = appDb;\n';
    assert.ok(!(await reported(TX_FILE, code)).includes("no-restricted-imports"));
  });

  it("allows tests to import appDb", async () => {
    const code = 'import { appDb } from "@/server/db/client";\nexport const x = appDb;\n';
    assert.ok(!(await reported(TEST_FILE, code)).includes("no-restricted-imports"));
  });

  for (const [label, file] of [["ordinary code", SERVER_FILE], ["tx.ts", TX_FILE], ["tests", TEST_FILE]] as const) {
    it(`still restricts the full motion component in ${label}`, async () => {
      const code = 'import { motion } from "motion/react";\nexport const x = motion;\n';
      assert.ok((await reported(file, code)).includes("no-restricted-imports"));
    });
  }
});

describe("withTx callbacks make no network calls", () => {
  const inside = (body: string) => `export const run = () => withTx({ role: "app_anon" }, async () => {\n${body}\n});\n`;

  const forbidden: Array<[string, string]> = [
    ["fetch", inside('await fetch("https://example.com");')],
    ["globalThis.fetch", inside('await globalThis.fetch("https://example.com");')],
    ["sendContactEmail", inside("await sendContactEmail(input);")],
    ["any send* helper", inside("await sendWelcomeEmail(input);")],
    ["a call nested in the callback", inside('if (ready) { const r = await fetch("https://example.com"); return r; }')],
  ];
  for (const [label, code] of forbidden) {
    it(`rejects ${label} inside the callback`, async () => {
      assert.ok((await reported(SERVER_FILE, code)).includes("no-restricted-syntax"));
    });
  }

  const allowed: Array<[string, string]> = [
    ["fetch before withTx", 'export const run = async () => {\n  await fetch("https://example.com");\n  return withTx({ role: "app_anon" }, async () => 1);\n};\n'],
    ["sending after withTx", 'export const run = async () => {\n  const row = await withTx({ role: "app_anon" }, async () => 1);\n  await sendContactEmail(row);\n};\n'],
    ["a callback that only queries", inside("return 1;")],
    ["a method that merely contains the word send", inside("await queue.resend(job);")],
  ];
  for (const [label, code] of allowed) {
    it(`allows ${label}`, async () => {
      assert.ok(!(await reported(SERVER_FILE, code)).includes("no-restricted-syntax"));
    });
  }
});
