import { defineConfig, devices } from "@playwright/test";
import { dummyEnv } from "./scripts/dummy-env.mjs";

/**
 * Visual + CLS regression harness. Runs against the production build, so run
 * `npm run build` first. An already-running server on :3000 is reused.
 */
export default defineConfig({
  testDir: "./tests",
  // Browser tests are *.spec.ts. Vitest owns *.test.ts (and the node:test files are *.unit.ts), which Playwright's
  // default pattern would otherwise pick up from the same folder and fail on.
  testMatch: "**/*.spec.ts",
  forbidOnly: Boolean(process.env["CI"]),
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  webServer: {
    command: "npm run start",
    port: 3000,
    reuseExistingServer: true,
    // env.ts requires every variable; these fake values keep the server bootable and reach no real service.
    env: { ...dummyEnv },
  },
  use: {
    baseURL: "http://localhost:3000",
  },
  projects: [
    {
      name: "desktop-1440x900",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "pixel-7",
      use: { ...devices["Pixel 7"] },
    },
  ],
});
