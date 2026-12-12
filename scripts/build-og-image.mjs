#!/usr/bin/env node
/**
 * Renders the static social card (app/opengraph-image.png, 1200x630) from the
 * site's own fonts and design tokens, using the text in data/portfolio.ts.
 * Static file: sharing a link never runs code on the server.
 *
 *   node --experimental-strip-types --no-warnings scripts/build-og-image.mjs
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { site } from "../data/portfolio.ts";

const font = (file) => new URL(`../app/fonts/${file}`, import.meta.url).href;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:J;src:url(${font("plus-jakarta-sans.latin.woff2")});font-weight:400 600}
@font-face{font-family:M;src:url(${font("jetbrains-mono.latin.woff2")});font-weight:400}
@font-face{font-family:I;src:url(${font("inter.latin.woff2")});font-weight:400 600}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#f5f4ef;color:#141413;padding:64px 72px;display:flex;flex-direction:column;justify-content:space-between;font-family:I}
.top{display:flex;justify-content:space-between;align-items:center;font:400 22px M;color:#595751;border-bottom:1px solid #d8d5cc;padding-bottom:24px}
.dot{width:14px;height:14px;background:#b53d24;display:inline-block;margin-right:14px}
h1{font:600 104px/1.02 J;letter-spacing:-0.03em}
.role{font:500 40px/1.2 J;color:#595751;margin-top:20px}
p{font:400 28px/1.45 I;color:#595751;max-width:900px}
</style>
<div class="top"><span><i class="dot"></i>${site.agency.name}</span><span>${site.agency.status}</span></div>
<div><h1>${site.name}</h1><div class="role">${site.role}, ${site.location.city}</div></div>
<p>${site.description}</p>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
// A file: page, because a page with no URL may not load file: fonts.
const dir = mkdtempSync(join(tmpdir(), "og-"));
const file = join(dir, "card.html");
writeFileSync(file, html);
await page.goto(`file://${file}`, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: new URL("../app/opengraph-image.png", import.meta.url).pathname });
await browser.close();
rmSync(dir, { recursive: true });
writeFileSync(new URL("../app/opengraph-image.alt.txt", import.meta.url), `${site.title}\n`);
