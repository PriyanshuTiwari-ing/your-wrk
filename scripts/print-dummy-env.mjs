#!/usr/bin/env node
/**
 * Prints the fake values from scripts/dummy-env.mjs.
 *
 *   node scripts/print-dummy-env.mjs >> "$GITHUB_ENV"                 # CI: KEY=value lines
 *   set -a; . <(node scripts/print-dummy-env.mjs --shell); set +a     # local shell
 */
import { dummyEnv } from "./dummy-env.mjs";

const shell = process.argv.includes("--shell");
for (const [key, value] of Object.entries(dummyEnv)) {
  console.log(shell ? `export ${key}='${value}'` : `${key}=${value}`);
}
