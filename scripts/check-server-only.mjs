/**
 * Every file under server/ must start with `import "server-only"`, so a Client Component that imports it fails the
 * build instead of shipping secrets or server code. Run via `npm run check:server-only` (also in CI).
 *
 * A file that cannot carry the marker is listed in EXEMPT with the reason. The reasons are all "something that runs
 * outside Next's server-only context imports it" (a config file, a CLI run with plain tsx) or "it is meant for the
 * browser too". A stale entry (the file is gone, or now has the marker) is also an error, so the list cannot rot.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** @type {Readonly<Record<string, string>>} */
export const EXEMPT = {
  "server/errors.ts": "client code may import the error types and codes; it holds no secrets (the lint rule allows it)",
  "server/result.ts": "client forms import the ActionResult type; tests/unit/errors.unit.ts requires it to stay marker-free",
  "server/auth/policy.ts": "pure session rules with no imports, documented as readable and testable on their own",
  "server/security/csp.ts": "loaded by next.config.ts, which runs before Next's server-only context exists",
  "server/security/headers.ts": "loaded by next.config.ts, which runs before Next's server-only context exists",
  "server/db/schema/auth.ts": "loaded by drizzle-kit and by scripts run with plain tsx (db:seed)",
  "server/db/schema/content.ts": "loaded by drizzle-kit and by scripts run with plain tsx (db:seed)",
  "server/db/schema/crm.ts": "loaded by drizzle-kit and by scripts run with plain tsx (db:seed)",
  "server/db/schema/index.ts": "loaded by drizzle-kit and by scripts run with plain tsx (db:seed)",
  "server/email/templates/ClientConfirmation.tsx": "rendered by scripts/email-preview.tsx, run with plain tsx",
  "server/email/templates/FounderNotification.tsx": "rendered by scripts/email-preview.tsx, run with plain tsx",
  "server/email/templates/layout.tsx": "shared by the two templates above",
  "server/services/project-mapping.ts": "re-exported by tests/unit/content-mapping.ts, which scripts/db-seed.ts loads with plain tsx",
};

const MARKER = /^import\s+(["'])server-only\1\s*;?\s*$/;

/** The first line of code: skips blank lines and any leading comments (line or block). */
function firstCodeLine(source) {
  let inBlock = false;
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (inBlock) {
      if (line.includes("*/")) inBlock = false;
      continue;
    }
    if (line === "" || line.startsWith("//")) continue;
    if (line.startsWith("/*")) {
      if (!line.includes("*/")) inBlock = true;
      continue;
    }
    return line;
  }
  return "";
}

function* walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.(ts|tsx|mts)$/.test(name) && !name.endsWith(".d.ts")) yield full;
  }
}

const SPEC = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*)(["'])([^"']+)\1/g;
const EXTENSIONS = ["", ".ts", ".tsx", ".mts", ".mjs", "/index.ts", "/index.tsx"];

/**
 * The file's text with what cannot load anything at runtime removed: comments, and `import type` / `export type`
 * statements (TypeScript erases them, so they never evaluate the module they name).
 */
function runtimeSource(file) {
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\b(?:import|export)\s+type\b[^;]*?\bfrom\s*(["'])[^"']+\1/g, "");
}

function resolveSpec(root, fromFile, spec) {
  let base;
  if (spec.startsWith("@/")) base = path.join(root, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  for (const ext of EXTENSIONS) {
    const candidate = base + ext;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/**
 * Entry points that run WITHOUT Next's server-only context, where `import "server-only"` throws: config files that
 * Next or drizzle-kit load themselves, and package.json scripts run with tsx but without --conditions=react-server.
 * @param {string} root
 * @returns {string[]} absolute paths
 */
export function toolingEntries(root) {
  const entries = ["next.config.ts", "drizzle.config.ts"].map((f) => path.join(root, f));
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  for (const command of Object.values(pkg.scripts ?? {})) {
    if (!/\btsx\b/.test(command) || command.includes("react-server")) continue;
    const file = /\btsx\s+(?:--\S+\s+)*(\S+\.(?:ts|tsx|mts))/.exec(command)?.[1];
    if (file) entries.push(path.join(root, file));
  }
  return entries.filter((f) => existsSync(f));
}

/**
 * Files reachable from `entries` through static imports, re-exports and dynamic imports with literal paths.
 * @param {string} root
 * @param {string[]} entries absolute paths
 * @returns {Map<string, string>} each reachable file, mapped to the entry it was reached from
 */
export function reachableFrom(root, entries) {
  /** @type {Map<string, string>} */
  const seen = new Map();
  for (const entry of entries) {
    const stack = [entry];
    while (stack.length > 0) {
      const file = stack.pop();
      if (seen.has(file)) continue;
      seen.set(file, entry);
      for (const match of runtimeSource(file).matchAll(SPEC)) {
        const next = resolveSpec(root, file, match[2]);
        if (next && /\.(ts|tsx|mts|mjs)$/.test(next)) stack.push(next);
      }
    }
  }
  return seen;
}

/**
 * @param {string} root repository root
 * @param {Readonly<Record<string, string>>} [exempt]
 * @returns {{ checked: number; problems: string[] }}
 */
export function checkServerOnly(root, exempt = EXEMPT) {
  const problems = [];
  const seen = new Set();
  let checked = 0;
  const dir = path.join(root, "server");
  if (!existsSync(dir)) return { checked, problems: ["server/ does not exist"] };

  for (const file of walk(dir)) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    seen.add(rel);
    checked += 1;
    const has = MARKER.test(firstCodeLine(readFileSync(file, "utf8")));
    const reason = exempt[rel];
    if (reason !== undefined) {
      if (reason.trim().length < 15) problems.push(`${rel}: the exemption needs a real reason`);
      if (has) problems.push(`${rel}: has the marker, so remove it from EXEMPT in scripts/check-server-only.mjs`);
    } else if (!has) {
      problems.push(`${rel}: must start with import "server-only" (or be added to EXEMPT, with a reason)`);
    }
  }
  for (const rel of Object.keys(exempt)) {
    if (!seen.has(rel)) problems.push(`${rel}: is in EXEMPT but does not exist, so remove it`);
  }

  // A file with the marker must not be loadable from tooling that runs without the server-only context.
  for (const [file, entry] of reachableFrom(root, toolingEntries(root))) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    if (!rel.startsWith("server/") || !seen.has(rel) || exempt[rel] !== undefined) continue;
    if (MARKER.test(firstCodeLine(readFileSync(file, "utf8")))) {
      const via = path.relative(root, entry).split(path.sep).join("/");
      problems.push(`${rel}: has the marker but ${via} (run without the server-only context) can load it; add it to EXEMPT with the reason`);
    }
  }
  return { checked, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { checked, problems } = checkServerOnly(root);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`check:server-only: ${problem}`);
    console.error(`check:server-only: ${problems.length} problem(s) in ${checked} files`);
    process.exitCode = 1;
  } else {
    console.log(`check:server-only: ok, ${checked} files under server/ (${Object.keys(EXEMPT).length} exempt, each with a reason)`);
  }
}
