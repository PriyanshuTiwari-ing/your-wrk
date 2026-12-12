import { defineConfig, devices } from "@playwright/test";

/**
 * Visual + CLS regression harness. Runs against the production build, so run
 * `npm run build` first. An already-running server on :3000 is reused.
 */
export default defineConfig({
  testDir: "./tests",
  forbidOnly: Boolean(process.env["CI"]),
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  webServer: {
    command: "npm run start",
    port: 3000,
    reuseExistingServer: true,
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
