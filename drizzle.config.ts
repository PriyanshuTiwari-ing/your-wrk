import { defineConfig } from "drizzle-kit";

// drizzle-kit runs outside Next, so the server-only env.ts cannot be imported here.
// eslint-disable-next-line no-restricted-properties
const url = process.env["DATABASE_URL"] ?? "";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema",
  out: "./drizzle",
  dbCredentials: { url },
});
