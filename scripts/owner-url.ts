/**
 * Reads and checks DATABASE_URL_MIGRATE for the owner-role scripts (db:migrate, db:seed): it must be set,
 * a valid URL, an unpooled host, and not an application login role. Exits with a message that never
 * contains the URL, which holds a password. Loads .env.local first; a variable already set in the shell wins.
 */
import { existsSync } from "node:fs";

export function readOwnerUrl(scriptName: string): { value: string; host: string } {
  const fail = (message: string): never => {
    console.error(`${scriptName}: ${message}`);
    process.exit(1);
  };

  if (existsSync(".env.local")) process.loadEnvFile(".env.local");

  // eslint-disable-next-line no-restricted-properties -- standalone CLI, outside Next
  const value = process.env["DATABASE_URL_MIGRATE"];
  if (!value) return fail("DATABASE_URL_MIGRATE is not set (unpooled owner URL, see .env.example).");

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return fail("DATABASE_URL_MIGRATE is not a valid URL.");
  }
  if (/-pooler(\.|$)/.test(url.hostname)) {
    return fail(`refusing to run on a pooled endpoint (${url.hostname}). Use the unpooled owner URL.`);
  }
  if (["savriol_app", "savriol_auth"].includes(decodeURIComponent(url.username))) {
    return fail("DATABASE_URL_MIGRATE uses an application login role; it must be the owner role.");
  }
  return { value, host: url.hostname };
}
