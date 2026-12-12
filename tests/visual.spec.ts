import { expect, test, type Page } from "@playwright/test";

/** Every route from docs/upgrade/INVENTORY.md. The last one is a deliberate 404. */
const routes = [
  { name: "home", path: "/", status: 200 },
  { name: "work-editorial-storefront", path: "/work/editorial-storefront", status: 200 },
  { name: "work-operations-dashboard", path: "/work/operations-dashboard", status: 200 },
  { name: "work-support-triage-agent", path: "/work/support-triage-agent", status: 200 },
  { name: "not-found", path: "/this-route-does-not-exist", status: 404 },
] as const;

/**
 * Below-the-fold groups reveal on scroll, so walk the page once before the
 * full-page capture. Test-only; it does not alter the app.
 */
async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(async () => {
    const step = Math.max(300, Math.floor(window.innerHeight / 2));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(500);
}

for (const route of routes) {
  test(`visual: ${route.name}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const response = await page.goto(route.path, { waitUntil: "networkidle" });
    expect(response?.status()).toBe(route.status);
    await settle(page);

    await expect(page).toHaveScreenshot(`${route.name}.png`, {
      fullPage: true,
      maxDiffPixelRatio: 0.001,
      // The header and footer clocks tick; everything else is static.
      mask: [page.locator("time")],
    });
  });
}
