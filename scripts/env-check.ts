/**
 * Checks a local environment file against env.ts before you start the app.
 *
 *   npm run env:check                 # checks .env.local
 *   npm run env:check -- path/to/file # checks another file
 *
 * Prints "env ok" or the names of the invalid variables, never their values. The package
 * script passes --conditions=react-server so the `server-only` import is a no-op outside Next.
 * Variables already set in the shell win over the file, as with Next.js.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { getEnv } from "../env";

const file = resolve(process.argv[2] ?? ".env.local");

if (existsSync(file)) {
  process.loadEnvFile(file);
  console.log(`loaded ${file}`);
} else {
  console.log(`no ${file} found; checking the variables already set in this shell`);
}

try {
  getEnv();
  console.log("env ok");
} catch (error) {
  // getEnv() throws an Error that names only the invalid keys, never their values.
  console.error(error instanceof Error ? error.message : "Invalid environment configuration.");
  console.error("See .env.example.");
  process.exit(1);
}
