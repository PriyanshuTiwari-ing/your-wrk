#!/usr/bin/env node
/**
 * Validates the environment at build time by importing env.ts, which parses it.
 * An invalid configuration then fails the build instead of shipping a site whose
 * proxy throws on every request. Run by `prebuild`.
 *
 *   node --conditions=react-server --experimental-strip-types scripts/check-env.mjs
 *
 * `--conditions=react-server` lets the `server-only` import resolve outside Next.
 */
try {
  await import("../env.ts");
  console.log("env ok");
} catch (error) {
  console.error("Invalid environment configuration:");
  if (error && Array.isArray(error.issues)) {
    for (const issue of error.issues) console.error(`  ${issue.path.join(".") || "(root)"}: ${issue.message}`);
  } else {
    console.error(`  ${error instanceof Error ? error.message : String(error)}`);
  }
  console.error("See .env.example. Nothing was built.");
  process.exit(1);
}
