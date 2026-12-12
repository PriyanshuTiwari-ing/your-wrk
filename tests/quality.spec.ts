import { expect, test, type Page } from "@playwright/test";
import { routes } from "./routes";

/**
 * Runs inside the page before any script. Sums layout-shift values, ignoring
 * shifts within 500ms of discrete user input (hadRecentInput), as CLS does.
 */
function observeLayoutShift() {
  const w = window as unknown as { __cls: number };
  w.__cls = 0;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
      if (!shift.hadRecentInput) w.__cls += shift.value;
    }
  }).observe({ type: "layout-shift", buffered: true });
}

const readCls = (page: Page) => page.evaluate(() => (window as unknown as { __cls: number }).__cls);

/** Layout shift budget: zero. */
test.describe("cumulative layout shift", () => {
  for (const route of routes) {
    test(`CLS is 0: ${route.name}`, async ({ page }) => {
      await page.addInitScript(observeLayoutShift);

      await page.goto(route.path, { waitUntil: "networkidle" });
      await page.mouse.wheel(0, 4000);
      await page.waitForTimeout(1500);

      expect(await readCls(page)).toBe(0);
    });
  }

  /**
   * A single wheel(0, 4000) stops at about 1,500px on the Pixel 7 emulation
   * (26% of the home page), so the sections below the fold would go untested.
   * Keep wheeling until the real bottom.
   */
  for (const route of routes) {
    test(`CLS is 0 scrolled to the bottom: ${route.name}`, async ({ page }) => {
      await page.addInitScript(observeLayoutShift);

      await page.goto(route.path, { waitUntil: "networkidle" });
      const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      for (let i = 0; i < 15 && (await page.evaluate(() => scrollY)) < max - 2; i++) {
        await page.mouse.wheel(0, 4000);
        await page.waitForTimeout(1200);
      }
      await page.waitForTimeout(1500);

      expect(await page.evaluate(() => scrollY), "the page was scrolled to the bottom").toBeGreaterThanOrEqual(max - 2);
      expect(await readCls(page)).toBe(0);
    });
  }

  /** Guards against the tests above passing because the observer is broken. */
  test("the observer detects a layout shift", async ({ page }) => {
    await page.addInitScript(observeLayoutShift);

    await page.goto("/", { waitUntil: "networkidle" });
    expect(await readCls(page)).toBe(0);

    await page.evaluate(() => {
      document.documentElement.style.overflowAnchor = "none";
      const hero = document.querySelector("main > section");
      if (!(hero instanceof HTMLElement)) throw new Error("hero section not found");
      hero.style.marginTop = "160px";
    });
    await page.waitForTimeout(1000);

    expect(await readCls(page)).toBeGreaterThan(0);
  });
});
