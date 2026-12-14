import path from "node:path";
import { defineConfig } from "vitest/config";
import { dummyEnv } from "./scripts/dummy-env.mjs";

const root = import.meta.dirname;

const appAliases = [
  // `server-only` throws outside a React Server build; tests are plain Node.
  { find: /^server-only$/, replacement: path.join(root, "tests/unit/stubs/server-only.ts") },
  { find: /^@\//, replacement: `${root}/` },
];

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["server/security/**"],
      reporter: ["text", "json-summary"],
      thresholds: { lines: 90 },
    },
    projects: [
      {
        resolve: { alias: appAliases },
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
          env: { ...dummyEnv, LOG_LEVEL: "info" },
        },
      },
      {
        resolve: {
          alias: [
            ...appAliases,
            // Neon's WebSocket driver cannot reach a plain Postgres container; see the shim.
            { find: /^@neondatabase\/serverless$/, replacement: path.join(root, "tests/integration/setup/neon-pg-shim.ts") },
          ],
        },
        test: {
          name: "integration",
          environment: "node",
          // LOG_LEVEL: the health tests make dependencies fail on purpose; keep their warnings out of CI logs.
          env: { ...dummyEnv, LOG_LEVEL: "error" },
          // drizzle imports the driver itself; inline it so the alias above applies to that import too.
          server: { deps: { inline: [/drizzle-orm/] } },
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/setup/global.ts"],
          hookTimeout: 120_000,
          testTimeout: 60_000,
          // Single fork: one test file at a time against the shared containers.
          pool: "forks",
          maxWorkers: 1,
          fileParallelism: false,
        },
      },
    ],
  },
});
