const { chromium } = require("playwright");
(async () => { const b = await chromium.launch(); const page = await b.newPage();
  await page.addInitScript(() => { window.__v = []; document.addEventListener("securitypolicyviolation", (e) => { if (e.effectiveDirective.startsWith("require-trusted")) window.__v.push({ sample: e.sample, src: e.sourceFile, line: e.lineNumber, blocked: e.blockedURI }); }); });
  await page.goto("http://localhost:3200/work/editorial-storefront", { waitUntil: "networkidle" }); await page.waitForTimeout(1500);
  console.log(JSON.stringify(await page.evaluate(() => window.__v))); await b.close(); })();
