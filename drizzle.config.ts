import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

/**
 * Configuration for drizzle-kit (generate, check, studio, push). The CLI reads this file; the app
 * never does. It cannot use env.ts, which requires every application variable and imports
 * `server-only`, so it reads DATABASE_URL_MIGRATE directly and validates it here.
 *
 * Migrations run only as the owner role, over the unpooled connection (docs/backend/MIGRATIONS.md).
 * The running app never reads DATABASE_URL_MIGRATE.
 *
 * Schema files that this config loads must import only "drizzle-orm" and each other, with relative
 * paths: drizzle-kit loads them outside Next.js, so the "@/" alias and `server-only` do not work there.
 */

// Same convention as `npm run env:check`: a variable already set in the shell wins over the file.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const APP_LOGIN_ROLES = ["savriol_app", "savriol_auth"];

/** Returns DATABASE_URL_MIGRATE or throws. No message ever contains the value, which holds a password. */
function migrationUrl(): string {
  const value = process.env["DATABASE_URL_MIGRATE"];
  if (!value) {
    throw new Error(
      "DATABASE_URL_MIGRATE is not set. drizzle-kit needs the unpooled owner connection string: " +
        "put it in .env.local or export it in the shell (see .env.example). The running app never reads it.",
    );
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // Deliberately not chained as a cause: the original error carries the whole value.
    throw new Error("DATABASE_URL_MIGRATE is not a valid URL. Expected postgresql://user:password@host/database.");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL_MIGRATE must start with postgresql:// (or postgres://).");
  }
  if (/-pooler(\.|$)/.test(url.hostname)) {
    throw new Error(
      "DATABASE_URL_MIGRATE points at a pooled endpoint (its host contains -pooler). " +
        "Migrations use the unpooled (direct) connection string.",
    );
  }
  if (APP_LOGIN_ROLES.includes(decodeURIComponent(url.username))) {
    throw new Error(
      "DATABASE_URL_MIGRATE uses an application login role. Migrations run as the owner role only; " +
        "the application roles have no privileges to change the schema.",
    );
  }
  return value;
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./server/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: { url: migrationUrl() },
  strict: true,
  verbose: true,
});
