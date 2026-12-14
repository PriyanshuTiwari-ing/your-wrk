#!/usr/bin/env node
/**
 * Validates the environment at build time by calling getEnv() from env.ts.
 * An invalid configuration then fails the build instead of shipping a site that
 * throws on first use. Chained into `npm run build`.
 *
 *   node --conditions=react-server --experimental-strip-types scripts/check-env.mjs
 *
 * `--conditions=react-server` lets the `server-only` import resolve outside Next.
 */
try {
  const { getEnv } = await import("../env.ts");
  getEnv();
  console.log("env ok");
} catch (error) {
  // getEnv() throws an Error that names only the invalid keys, never their values.
  console.error(error instanceof Error ? error.message : "Invalid environment configuration.");
  console.error("See .env.example. Nothing was built.");
  process.exit(1);
}
