#!/usr/bin/env node
// PreToolUse guard: denies edits to the public frontend. Never blocks on its own errors:
// any parse problem or unexpected input exits 0 with no output.
import { relative, isAbsolute, sep } from "node:path";

// Paths are repo-relative with forward slashes. components/ covers the motion, Lenis and theme islands.
const FROZEN = [
  /^components\//,
  /^app\/globals\.css$/,
  /^app\/fonts\//,
  /^lib\/motion\.ts$/,
];

const DENY = {
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: "UI freeze: this file is part of the public frontend.",
  },
};

function toRepoPath(filePath, root) {
  const rel = isAbsolute(filePath) ? relative(root, filePath) : filePath;
  return rel.split(sep).join("/").replace(/^\.\//, "");
}

try {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw);
  const toolInput = input?.tool_input ?? {};
  const filePath = toolInput.file_path ?? toolInput.path;
  if (typeof filePath === "string" && filePath.length > 0) {
    const root = process.env.CLAUDE_PROJECT_DIR || input?.cwd || process.cwd();
    const repoPath = toRepoPath(filePath, root);
    if (FROZEN.some((pattern) => pattern.test(repoPath))) {
      process.stdout.write(JSON.stringify(DENY));
    }
  }
} catch {
  // Never block on a hook bug.
}
process.exit(0);
