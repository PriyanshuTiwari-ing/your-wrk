#!/usr/bin/env node
// Stop hook: typechecks before Claude finishes. Exit 2 (with the first 40 lines of tsc output on
// stderr) asks Claude to fix the errors. Guards against loops and never blocks on its own failure.
import { spawnSync } from "node:child_process";

try {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  let input = {};
  try {
    input = JSON.parse(raw);
  } catch {
    process.exit(0);
  }
  // Already continuing because of this hook: do not re-enter.
  if (input?.stop_hook_active === true) process.exit(0);

  const cwd = process.env.CLAUDE_PROJECT_DIR || input?.cwd || process.cwd();
  const result = spawnSync("npx", ["tsc", "--noEmit"], { cwd, encoding: "utf8", timeout: 120_000 });

  // Timeout, missing npx or any spawn problem: let the session end.
  if (result.error || result.status === null) process.exit(0);

  if (result.status !== 0) {
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.split("\n").slice(0, 40).join("\n");
    process.stderr.write(`Typecheck failed (npx tsc --noEmit). Fix these before finishing:\n${output}\n`);
    process.exit(2);
  }
} catch {
  // Never block on a hook bug.
}
process.exit(0);
