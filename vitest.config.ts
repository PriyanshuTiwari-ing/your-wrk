import path from "node:path";
import { defineConfig } from "vitest/config";
import { dummyEnv } from "./scripts/dummy-env.mjs";

const root = import.meta.dirname;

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
        resolve: {
          alias: [
            // `server-only` throws outside a React Server build; tests are plain Node.
            { find: /^server-only$/, replacement: path.join(root, "tests/unit/stubs/server-only.ts") },
            { find: /^@\//, replacement: `${root}/` },
          ],
        },
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
          env: { ...dummyEnv, LOG_LEVEL: "info" },
        },
      },
      {
        test: {
          name: "integration",
          environment: "node",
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
