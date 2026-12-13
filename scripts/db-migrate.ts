import { runMigrations } from "../db/migrate.ts";

// eslint-disable-next-line no-restricted-properties -- CLI entry point, not app code
const url = process.env["DATABASE_URL_OWNER"];
if (!url) {
  console.error("DATABASE_URL_OWNER is required (schema owner role).");
  process.exit(1);
}
const applied = await runMigrations(url);
console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Nothing to apply.");
