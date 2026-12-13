# Upgrade inventory (Phase 0.1)

Recorded on branch `upgrade/0-baseline` from the unmodified site. No code was changed to produce this file.

## Package manager and paths
- Lockfile: `package-lock.json` → **npm**.
- No `src/` directory: all paths below are repo-root relative. Alias `@/*` → `./*` already exists in `tsconfig.json`.

## Versions (read from `node_modules`)
| Package | Version | Note |
|---|---|---|
| next | 16.5.1 | ≥ 16, so the plan's `proxy.ts` / `cacheComponents` wording applies |
| react / react-dom | 19.3.1 | |
| motion | 15.0.2 | imported only from `motion/react`; `framer-motion` 15.0.2 is its dependency, never imported directly |
| lenis | 1.3.30 | `lenis/react` |
| tailwindcss | 4.3.3 | via `@tailwindcss/postcss`; no `tailwind.config.*` |
| typescript | 5.9.3 | strict |
| zod | 4.6.7 | **transitive only** (`eslint-config-next` → `eslint-plugin-react-hooks`). Not a direct dependency and not used by app code |
| next-themes | 0.4.6 | |

## Middleware / proxy
None. No `middleware.ts`, `proxy.ts` (root or `src/`). No response headers are set in `next.config.ts` (`reactStrictMode`, `poweredByHeader: false` only).

## `'use client'` files and why
All 12 live in `components/` (none in `components/islands/`; see Conflicts).

| File | Browser API / reason |
|---|---|
| `components/ThemeProvider.tsx` | `next-themes`: `localStorage`, class on `<html>`, injected inline script |
| `components/MotionProvider.tsx` | `LazyMotion` / `MotionConfig` context (`prefers-reduced-motion`) |
| `components/SmoothScroll.tsx` | Lenis on `window` scroll, Motion `frame` loop (`requestAnimationFrame`), `matchMedia` |
| `components/Reveal.tsx` | `whileInView` (`IntersectionObserver`), `useReducedMotion` |
| `components/HeaderClock.tsx` | `setInterval`, `Intl.DateTimeFormat` clock via `useSyncExternalStore` |
| `components/ThemeToggle.tsx` | `next-themes` `useTheme`, `useSyncExternalStore` for mount detection |
| `components/AnchorLink.tsx` | Lenis instance, `window.history.pushState`, `usePathname` |
| `components/ScrollToTopButton.tsx` | Lenis / `window.scrollTo` |
| `components/CopyEmailButton.tsx` | `navigator.clipboard`, `document.execCommand`, timers |
| `components/MagneticButton.tsx` | pointer events, `matchMedia`, `getBoundingClientRect`, motion values |
| `components/WorkIndex.tsx` | pointer/focus events for hover preview state |
| `components/CaseStudyDrawer.tsx` | `document` key events, focus management, `inert`, scroll lock, `router.back()` |

## Motion and Lenis usage
- `motion/react`: `MagneticButton`, `SmoothScroll`, `MotionProvider`, `CaseStudyDrawer`, `WorkIndex`, `Reveal`, `lib/motion.ts`.
- `lenis/react`: `SmoothScroll` (single root instance, `autoRaf: false`, stepped from Motion `frame.setup`), `CaseStudyDrawer`, `AnchorLink`, `ScrollToTopButton`.
- Lenis is not mounted under `prefers-reduced-motion: reduce`.

## Design tokens
- `app/globals.css`: `:root` / `.dark` semantic variables (`--surface-*`, `--line-*`, `--ink-*`, `--brand-accent*`, `--signal-ok`, `--sheet-shadow`, `--scrim`, `--header-h`), `@theme inline` colour/font/radius bridge, `@theme` fluid type scale (`text-display` … `text-meta`), `@utility tabular-meta`, `@custom-variant dark` and `hoverable`, `@layer base`.
- Fonts: `next/font/google` (Plus Jakarta Sans → `--font-jakarta`, Inter → `--font-inter`, JetBrains Mono → `--font-jetbrains`), self-hosted by Next at build time. No font files in the repo.
- Authority docs: `DESIGN.md`, `CONTENT_BRIEF.md`.

## Routes (from `npm run build`)
| Route | Rendering |
|---|---|
| `/` | Static |
| `/_not-found` | Static |
| `/work/[slug]` → `editorial-storefront`, `operations-dashboard`, `support-triage-agent` | SSG (`generateStaticParams`) |
| `@drawer/(.)work/[slug]` (intercepting, soft navigation only) | SSG for the same three slugs |
| `/icon.svg` | Static |

No dynamic (per-request) routes, route handlers or API routes.

## Third-party resources
- Scripts: none. No `next/script`.
- Iframes: none.
- External image hosts: none (`next/image` is only used for an optional local `cover`, currently `null`).
- External requests at runtime: none (fonts are self-hosted).

## `dangerouslySetInnerHTML` / `innerHTML` / `eval`
- `app/page.tsx:76`: JSON-LD `<script type="application/ld+json">`; content is built from `data/portfolio.ts` and `<` is escaped to `<`.
- `innerHTML`, `eval`, `new Function`: none.
- Note for the CSP phase: this inline JSON-LD script and the `next-themes` inline script both need a nonce or hash.

## Hosting
Undetermined. No `vercel.json`, `netlify.toml`, `wrangler.*`, `.vercel/`, `Dockerfile` or `fly.toml`. Production domain is also a placeholder (`site.url` in `data/portfolio.ts`).

## Conflicts with the plan (not rewritten, per rule 7)
1. **Rule 3 (`'use client'` only in `src/components/islands/`).** All 12 client components are in `components/`. Moving them would touch every import and is outside the "zero visual regression" scope, so they stay. New client code added by later phases should go in `components/islands/`.
2. **`cacheComponents` / `partialPrefetching`.** The version gate says to use them for next ≥ 16. They are currently **off** on purpose (the `create-next-app` default was removed because Activity-based route preservation adds risk to the intercepted drawer; see `WALKTHROUGH.md`). Re-enabling needs its own drawer regression check.
3. **Rule 8 commands are missing** from the plan text (the code block was empty). Assumed gate per `CLAUDE.md`: `npx tsc --noEmit && npm run lint && npm run build`.
4. **Branch policy.** This session may only push to `claude/sleepy-dijkstra-rbpp63`, so `upgrade/0-baseline` exists locally and its commits are mirrored to that branch.

---

## Phase 1 updates (branch `upgrade/1-security`)

The baseline sections above describe the unmodified site. Phase 1 changed these facts:

- **Route handlers:** `/api/csp-report` (dynamic, POST only). It is the only route that accepts a body.
- **Proxy:** `proxy.ts` now exists (matcher `/api/:path*`, Node runtime). It rate limits non-GET/HEAD/OPTIONS requests with Upstash and fails open.
- **Headers:** `next.config.ts` now sends the security header set and a report-only CSP plus report-only Trusted Types on every route; `experimental.sri` is on.
- **New dependencies:** `@upstash/ratelimit`, `@upstash/redis`. `zod` is still not a direct dependency.
- **New environment variables** (see `.env.example`): `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RATE_LIMIT_SECRET` (32+ characters), optional `CSP_ENFORCE=1`.
- **Third-party hosts:** still none, so `frameSrc`, `imgSrc` and `connectSrc` stay empty.

### Step 1.7 finding: nothing to apply, and one conflict (not rewritten, per rule 7)

Checked for anything the step targets:

| Looked for | Found |
|---|---|
| `route.ts` files | `app/api/csp-report/route.ts` only |
| Server Actions (`'use server'`), `pages/api` | none |
| `<form>`, `<input>`, `<textarea>`, `onSubmit`, `FormData` | none |
| Client code that POSTs a body (`fetch`, `sendBeacon`) | none |
| Email sending (Resend, Nodemailer, SES, SMTP, …) | none |

Contact today is a `mailto:` link, an optional Cal.com link and a copy-to-clipboard button. There is no contact route, no honeypot target and no email body to escape.

**Conflict: `/api/csp-report` cannot take the plan's treatment.** Tested against a real Chromium report (captured from a local server):

| Plan control | Result on the real request | Why |
|---|---|---|
| `assertSameOrigin` | passes | the browser sends `Origin: http://localhost:3002` matching `Host` |
| `parseJson` | **415 `unsupported_media_type`** | reports arrive as `application/csp-report` (legacy) or `application/reports+json` (Reporting API); `parseJson` accepts only `application/json` |
| `z.strictObject` | accepts today's body, **rejects it with one extra field** | browsers add report fields over time; strict parsing would silently drop valid reports |
| Honeypot / `startedAt` | n/a | not a form |

Applying the plan here would make the endpoint reject every real report while still returning a normal-looking response. The route already enforces what applies to a beacon: POST only, a content-type allowlist (415), an 8 KB cap (413), 20% sampled logging, 204, and proxy rate limiting.

**Open decision:** the contact/API validation controls (strict schema, honeypot + `startedAt`, same-origin + `parseJson`, `{ error: code }` mapping, HTML-escaping email fields, hidden honeypot input) need a contact form and route to exist first. Building one is a product and visual change (fields, destination, email provider, secrets) and a visual-baseline update, so it needs its own decision.

### Step 1.8 supply chain

- **`.npmrc`** (npm project): `min-release-age=1`, `ignore-scripts=true`.
- **`min-release-age` needs npm ≥ 11.10.** Checked: 11.9.0 and older report the key as unknown, 11.10.0 and 12.x enforce it. npm 10 (bundled with Node 22, and what this container has) **ignores it silently**, with no warning, so the cooldown does nothing until installs run on npm ≥ 11.10. Verified on npm 12.2.3: with the setting, a fresh `npm install lucide-react@latest` resolved `1.90.0` instead of the 5.7-hour-old `1.91.0`.
- **`npm ci` is not subject to the cooldown.** It installs what the lockfile pins. Four direct dependencies in the current lockfile are younger than 24h (checked at commit time): `lucide-react` 1.91.0, `eslint` 10.17.0, `impeccable` 4.13.11, `postcss` 8.5.35.
- **`ignore-scripts=true`** has no effect on today's tree (no locked package declares an install script). A clean `npm ci` followed by the full gate passes with it.
- **GitHub Actions:** the repo has no `.github/` directory and no CI of any kind, so there is nothing to pin. A new workflow would need real commit SHAs for `actions/checkout` and `actions/setup-node`, `permissions: contents: read`, and `npm ci`.
- **pnpm:** not used (`package-lock.json`), so `pnpm-workspace.yaml` was not created.
- **Fresh clones:** `npx tsc --noEmit` fails until `.next/types` exists (`PageProps` / `LayoutProps` are generated). Run `npx next typegen` (or `npm run build`) before `tsc` in CI.

---

## Phase 2 updates (branch `upgrade/2-performance`)

### Step 2.1 Cache Components

- `next.config.ts`: `cacheComponents: true`, `partialPrefetching: true`, `images` (`avif` + `webp`, qualities `[75, 90]`, `minimumCacheTTL` 30 days). This resolves conflict 2 above (the flags were off on purpose).
- The build has **no errors**. Every original route keeps its rendering (`/` static, three case studies static). The only new entries are `◐ /work/[slug]` and `◐ /(.)work/[slug]`: the partial-prerender shell served for slugs that are not in `generateStaticParams`.
- **Plan items that did not apply** (nothing triggered them): no `cookies()`, `headers()`, `searchParams` or uncached `fetch` anywhere, so no `<Suspense>` wrapping was needed; content is a static module (`data/portfolio.ts`), so there are no data loaders to turn into `'use cache'` functions (no `cacheLife`, `cacheTag` or `server-only`); there is no CMS, so no `/api/revalidate` route was added (and `zod` is still not a direct dependency).

Enabling the flag changed behaviour in three places, each fixed:

1. **Unknown slugs answered 200.** With Cache Components the shell is sent before `notFound()` runs, so `/work/nope` became a soft 404 (`noindex`, status 200). A `rewrites()` rule in `next.config.ts` now sends any `/work/<slug>` outside the project list (derived from `data/portfolio.ts`) to a path that matches no route, which returns a real 404, for RSC requests too. The docs suggest a Proxy check; that would have widened the `proxy.ts` matcher, which is deliberately `/api/:path*` only.
2. **Case variants.** Routing is case-insensitive, so `/work/Editorial-Storefront` slipped past the rewrite and soft-404'd. `getProject` is now case-insensitive; the canonical URL is the lowercase one.
3. **The drawer broke on re-open.** Next keeps the previous route mounted but hidden (React `<Activity>`), so `open = false` survived the first close and the next visit re-ran the effects (page locked and `inert`) with no dialog rendered, leaving the page frozen. `CaseStudyDrawer` now resets `closing` in a `useLayoutEffect` cleanup, renders only while the URL is its own route, and guards `router.back()` so browser Back cannot navigate twice. Title ids are now `case-study-title-<variant>-<slug>` so hidden copies cannot make `aria-labelledby` resolve to another project's title.

Hidden drawers remain in the DOM as `display:none` (not in the accessibility tree). Tests that count `[role="dialog"]` elements must count visible ones.

### Step 2.2 Islands directory

Moved with `git mv` (history kept) into `components/islands/`; names, exports and props are unchanged, and each file differs from its original only by the one-line browser-API comment beside `"use client"`:

`AnchorLink`, `CaseStudyDrawer`, `MagneticButton`, `MotionProvider`, `Reveal`, `ScrollToTopButton`, `SmoothScroll`, `WorkIndex`. Importers use `@/components/islands/<Name>`. `lib/motion.ts` is shared constants (not a client file) and stays.

- **Scope:** the step covers Lenis/Motion client code, so four client files remain in `components/`: `ThemeProvider`, `ThemeToggle`, `HeaderClock`, `CopyEmailButton` (none use Lenis or Motion). Conflict 1 above is therefore only partly resolved (8 of 12 client files are in `islands/`).
- **Boundary audit** (19 use sites of client components from server files): every prop is a string, boolean, number, a serializable array (`WorkIndex projects`) or `children`. No function props, and no JSX passed except through `children`. `Section` (shared by server pages and the client `WorkIndex`) receives its `railExtra` JSX from within the client file, which is allowed.

### Step 2.3 Lenis on Motion's frame loop

`components/islands/SmoothScroll.tsx` already drove Lenis from Motion's frame loop with `autoRaf: false`, so the only code change is `anchors: true` (the one option the plan fixes that was not already set). Existing options are carried over exactly: `lerp: 0.085`, `smoothWheel: true` (no `duration` or `easing` were ever set), `syncTouch: false`. `respectReducedMotion` is not set, so it stays at its default (`true`).

The pasted snippet differed from the existing code in ways that were **deliberately not applied**:

| Snippet | Kept instead | Why |
|---|---|---|
| `frame.update(update, true)` | `frame.setup(update, true)` | `update` runs after Motion's `read` step, so any scroll-linked Motion value would lag by one frame. The project spec says never to use it. (The app has no scroll-linked values today, so this is future-proofing, not a measured difference.) |
| `smooth-scroll.tsx`, `{children}` wrapper | `SmoothScroll.tsx`, a sibling that renders no children | Matches repo naming. Wrapping children would remount the whole tree whenever the reduced-motion state changes |
| `import 'lenis/dist/lenis.css'` in the component | one `@import` in `app/globals.css` | A second import would duplicate the stylesheet |
| Lenis always mounted | not mounted under `prefers-reduced-motion: reduce` | Stricter than relying on `respectReducedMotion`; covered by the interaction suite |

The snippet's JSX body and option values were lost in transit, so `anchors: true` is inferred (the default is `false`, and the plan says it is "fixed"). **A/B result** (9 scenarios: four nav links, the hero button, the skip link, nav then browser Back, nav then Back to top, wheel scroll): identical final scroll positions, landing offsets, history entries (+1 per click) and settle times (within one 40ms sample) with and without it. In practice it is a no-op for `AnchorLink`, and it makes any plain `#hash` link smooth too.

### Step 2.4 LazyMotion

Done as specified, except that the feature bundle is loaded **synchronously** (measured, see below):

- `components/islands/motion-features.ts` default-exports `domAnimation`. `domMax` is not needed: nothing in the app uses `layout`, `layoutId` or drag (checked by grep).
- `MotionProvider` imports it and passes it to `LazyMotion` (`strict`), inside `MotionConfig reducedMotion="user"`. `LazyMotion` was already in place; the file is the new part.
- Codemod: the app already used `m.*` everywhere (no full `motion.` components), so the change was `import { m } from "motion/react"` to `import * as m from "motion/react-m"` in `MagneticButton`, `CaseStudyDrawer`, `WorkIndex` and `Reveal` (hooks and `AnimatePresence` still come from `motion/react`). Every animation prop and value is untouched.
- Root layout is now `ThemeProvider > MotionProvider > SmoothScroll > (skip link, #app-root, drawer slot)`, with no added DOM. `SmoothScroll` takes `children` and renders Lenis beside them in a fragment (not around them), so `children` keeps a fixed position. File names stay PascalCase (`MotionProvider.tsx`, `SmoothScroll.tsx`) as in 2.3.

**Why not the async loader** (`features={() => import("./motion-features").then((m) => m.default)}`, the pattern in Motion's docs). Mobile viewport, 7 runs each, median:

| | JS transferred | Hero heading fully visible, slow-4G + 4x CPU | unthrottled |
|---|---|---|---|
| Before step 2.4 | 206.3 KB / 10 files | 2907 ms (2841 to 3204) | 537 ms |
| **Sync + `react-m` (shipped)** | **205.9 KB / 10 files** | **2866 ms (2849 to 2978)** | 570 ms (543 to 596, noise) |
| Async loader | 214.5 KB / 12 files | 3012 ms (2961 to 3043) | 552 ms |

The async variant is larger (+8 KB from chunk overhead) and slower: the waterfall shows two extra chunks (8.9 KB + 17.2 KB) requested only at about 2.3 s, after the main scripts finish and hydration starts, because the hero reveals via Motion on mount and needs the features immediately. It would pay off once the hero no longer depends on Motion for its first paint.

**Related, not changed here:** the hero heading starts at `opacity: 0` (server HTML) and is only revealed after hydration, about 2.9 s on slow-4G/4x CPU, which conflicts with the plan's rule 2 (never start the LCP element at opacity 0). That is a separate step, and it is the precondition for switching to the async loader.

`prefers-reduced-motion` is read once on load: toggling it at runtime does not mount or unmount Lenis (existing behaviour of Motion's `useReducedMotion`).

### Step 2.5 Animation audit

**Part 1: layout-property animations. None found, no code change.** Three independent measures over a full interaction script (load, scroll reveals, row hover, press, drawer open/scroll/next/close, theme toggle, anchor nav, copy), run before and after the change:

| Source | What animates |
|---|---|
| Computed `transition-property` (non-zero duration) | colours (paint-only), `transform`, `translate`, `scale`, `rotate` |
| Inline styles written at runtime (MutationObserver) | `opacity`, `transform` (plus `color-scheme`, `pointer-events`, and the non-animated `display` and `overflow`: Activity hiding a route, and the drawer's scroll lock) |
| Running animations (`getAnimations()` keyframes) | `opacity`, `transform`, `translate`, colours |

The source scan agrees: no `transition-all`, no arbitrary transition lists, and Motion variants only name `opacity`, `x`, `y`, `scale`. Hover colour transitions are paint-only and are specified in DESIGN.md, so they stay.

**Part 2: the hero started at `opacity: 0` and waited for hydration.** The reveal ran through Motion, so the server HTML shipped the hero invisible and it only appeared after JS loaded and hydrated (and never without JS). It is now pure CSS (`hero-rise`, `hero-reveal`, `hero-fade` in `app/globals.css`), running from first paint with the same timing (580 ms, y 16 to 0, 60 ms stagger, same ease):

- The heading and the positioning paragraph **only rise and are never transparent**. The paragraph is what Chrome reports as the LCP element on mobile (the heading on desktop), so rule 2 applies to both.
- The decorative focus strip still fades and rises.
- Reduced motion: the strip fades in 180 ms, the rest is static (previously every hero item faded).
- `HeroStagger`, `HeroItem`, `heroContainer`, `heroItem` and `DURATION.hero` were removed as dead code; the hero is now plain server markup with one less client island. DESIGN.md's "Hero mount" row is updated.

| Mobile viewport, median of 7 | before | after |
|---|---|---|
| Heading fully visible, unthrottled | 551 ms | **74 ms** |
| Heading fully visible, slow-4G + 4x CPU | 2872 ms | **716 ms** |
| Reported LCP (unthrottled / throttled) | 80 / 760 ms | 84 / 780 ms |
| JS transferred | 205.9 KB | 205.8 KB |

The old "80 ms LCP" was misleading: Chrome counted the paragraph while it sat invisible inside an opacity-0 wrapper. A first attempt that left the paragraph fading from 0 made the reported LCP worse (728 ms), which is how this was found; the shipped version starts it visible, so reported LCP equals FCP and the text really is visible then. With JavaScript disabled the hero is now fully visible.

**Settled-state check:** the committed reduced-motion baseline passes (10/10), and a temporary motion-enabled spec compared the settled home page against the same baseline images on desktop and Pixel 7 (both pass; the spec was removed). No snapshots were updated.

**Not changed:** below-the-fold sections (`Reveal`) still start at `opacity: 0` until hydration, so they stay blank without JS and could become LCP candidates on very tall viewports. The same CSS approach would fix them.

### Step 2.6 Images

There is one `next/image` usage (`ProjectVisual`), and **no image renders today**: every project's `cover` is `null`, so the SVG diagrams show instead. The code was changed anyway and verified with a temporary 3:2 test image (since removed, along with the temporary data change).

- **Sizing (unchanged, already compliant):** `fill` inside a `relative aspect-[16/10]` frame, `object-cover`. Verified: the `<img>` box equals the frame's inner box and the crop is unchanged (a 3:2 image crops top and bottom).
- **Priority:** `priority` is deprecated in Next 16, so it is now `preload` plus `fetchPriority="high"`, applied to **one** image only: the standalone case-study page's visual (its hero). It was previously passed to the drawer as well. Verified in the real markup: the page image has `fetchPriority="high"`, no `loading="lazy"` and a matching `<link rel="preload" as="image">`; the drawer image, and all six home images, have none (home images are `loading="lazy"`).
- **`sizes`:** the single generic value (`(min-width: 1024px) 780px, 100vw`) matched none of the four contexts. `ProjectVisual` now requires a `sizes` prop and exports `VISUAL_SIZES`, derived from measured grid widths (frame width minus its 1px border on each side): drawer, standalone page, index row (below lg, and lg+ on touch), index rail (lg+ with hover).
- **Verification** (225 checks, fresh browser context for each, DPR 1 and 2, 8 widths from 375 to 1440): `sizes` is within the classic-scrollbar width (about 15 px) of the rendered width in every context, the browser picks the expected srcset file (smallest one at or above the pixels shown), never upscales, and never fetches more than 2x what is needed. CLS stays 0 while images load, and the hidden variant of each frame is not downloaded (one request per visible project, not two).
- **Browser cache reuse:** if the same image was already loaded at a larger width (for example the home row frame, then opening the drawer), Chrome reuses it instead of fetching the exact-size variant. Observed: the drawer open made 0 new requests. This is expected and harmless.
- **Not verifiable yet:** real screenshots do not exist. When `public/work/<slug>/` captures are added, keep them 16:10 to avoid cropping, and re-check `sizes` if the layout widths change.

### Step 2.7 Fonts

`next/font/google` (already self-hosted at build time) is replaced by `next/font/local` with Latin-only woff2 files in `app/fonts/`, built by `scripts/build-fonts.py` (see `app/fonts/README.md`). CSS variable names (`--font-jakarta`, `--font-inter`, `--font-jetbrains`) and every Tailwind token are unchanged; `display: "swap"` and `adjustFontFallback: "Arial"` as specified.

| | before (Google latin woff2) | after |
|---|---|---|
| Plus Jakarta Sans | 27.3 KB, wght 200–800 | 17.5 KB, wght 400–600 |
| Inter | 48.4 KB, wght 100–900 | 27.7 KB, wght 400–600 |
| JetBrains Mono | 40.4 KB, wght 100–800 | 19.5 KB, static 400 |
| **Total on the wire** | ~113 KB | **~64.7 KB (-43%)** |

- **What the CSS needs:** only weights 400, 500, 600 (mono only 400), and `tabular-nums` (`tnum`) plus `no-contextual`; no `ssXX` features. The weight axis is clamped to 400–600 (the real saving), unused features (`frac`, `numr`, `dnom`, `pnum`) are dropped, `tnum` is kept. Name records are kept, so each file still carries its copyright and licence notice (SIL OFL).
- **Subset:** Google's `latin` unicode range, unchanged, so coverage and rendering match the old files. `→` (U+2192) and `✓` (U+2713) are not in that range and **already rendered in a fallback font before this step**; they still do.
- **Visual equivalence:** glyph outlines match Google's to within 1 font unit (integer rounding of the re-instanced variable fonts: at most 0.08 px at the 76 px display size; no structural differences; JetBrains Mono is bit-identical). The committed baseline passes (10/10) and an exact-pixel run shows only 10 to 120 differing pixels per page (a few anti-aliased edges), no layout changes.
- **Family names:** `next/font/local` names the `@font-face` families `jakarta`, `inter` and `jetbrains` (derived from the variable names) instead of "Plus Jakarta Sans" etc. Anything that asserted the old computed names needs updating; the typefaces are unchanged.

**CLS and the `optional` rule.** The container has no Arial, so `adjustFontFallback` (built on `local("Arial")`) had no effect and a first CLS test read 0 for both before and after, which proved nothing (a deliberate negative control also read 0). With a metric-identical stand-in installed as "Arial" (test environment only, since removed), a swap-vs-fallback layout diff over 8 widths and 2 pages showed real shifts of up to ~55 px **in the original Google build too**, and the local build is no worse (worst 52.8 px, fewer elements moved). Event-based CLS under realistic throttling, same machine:

| | 412 px home | 1440 px home | 412 px detail | 1440 px detail |
|---|---|---|---|---|
| Before (Google, swap) | 0.0001 | 0.0069 | 0.0004 | 0.0001 |
| **After (local, swap)** | 0.0002 | **0.0033** | 0.0004 | 0.0001 |

Unthrottled CLS is 0.0000 in both. Worst case is 0.0033 against the project target of CLS < 0.1, so the "CLS test fails, use `optional`" condition was **not met**, and `optional` was tried and rejected: it cut late-font CLS to 0 in most cases, but on routes without a font preload the font is not used at all for that view. `/` and `/work/*` get preloads through a `Link:` response header; the 404 response has none, so its heading rendered in the fallback face (2 of 10 baseline shots failed by 23 to 37 thousand pixels). The remaining shift is the positioning paragraph rewrapping: it is capped at `max-w-[60ch]` and `ch` is font-dependent. That measure is in the design spec, so it was left alone.

**Not verified:** real Windows/macOS/Android font fallback behaviour (the "Arial" used in testing was Liberation Sans, which is metric-compatible by design). Android has no Arial, so there the fallback adjustment is a no-op.

### Step 2.8 CLS test (part 1)

`tests/quality.spec.ts`, run for every route in `tests/routes.ts` (now shared with `tests/visual.spec.ts`) on both device projects. The test as specified: a `PerformanceObserver` on `layout-shift` (`buffered: true`, ignoring `hadRecentInput`) added in an init script, `goto(..., { waitUntil: "networkidle" })`, `mouse.wheel(0, 4000)`, wait 1500 ms, expect the sum `toBe(0)`.

Two companions were added, because the specified sequence alone leaves gaps (found by probing it):

- **Scrolled to the bottom.** A single `wheel(0, 4000)` stops at about 1,524 px on the Pixel 7 emulation (26% of the 5,878 px home page); on desktop it reaches the bottom. The extra test keeps wheeling until the real bottom and asserts it got there before checking CLS, so every below-the-fold section is covered. CLS is 0 there on both projects.
- **Observer self-check.** Injects a 160 px visible shift (with `overflow-anchor: none`, since Chrome's scroll anchoring hides shifts above the viewport) and expects CLS > 0, so the zero-checks cannot pass because the observer is broken. It must be a visible shift: a first control that injected content above the viewport read 0 on mobile.

Result: 22 quality tests pass, 66 of 66 across three repeats, and the 10 visual tests still pass.

**Environment note:** CLS is exactly 0 on a fast local server. As found in step 2.7, on a machine that has Arial and a slow font fetch, a late font swap can add up to about 0.007, so a strict `toBe(0)` could flake under heavy network throttling (not an issue against `next start` on localhost).

---

## Gate 2 (end of Phase 2)

Run on `upgrade/2-performance` at `dbea934`.

| Check | Result |
|---|---|
| `tsc`, lint, build | pass. `/`, the three case studies and the 404 are static (`○`); `◐` is only the shell for unknown slugs; the only dynamic entries are `/api/csp-report` and the proxy |
| `framer-motion` / `import { motion }` / `@studio-freight` in code | none. (The plan's single-quoted grep patterns match nothing in this repo, which uses double quotes, so both quote styles were searched; the pattern finds the legitimate `motion/react-m` imports.) There is no `src/`, so the paths were `app components lib data tests scripts` |
| `"use client"` outside `components/islands` | 4 files, each with a browser-API reason: `ThemeProvider` and `ThemeToggle` (next-themes: `localStorage`, `<html>` class), `HeaderClock` (`setInterval`), `CopyEmailButton` (`navigator.clipboard`). They use neither Lenis nor Motion, so step 2.2 left them in place. The other 8 client files are in `islands/` |
| `npx playwright test` | 32 of 32 (10 visual, 22 CLS) |
| `npx @lhci/cli autorun` | pass: 6 runs (home and a case study, 3 each), mobile with Lighthouse's simulated slow-4G and 4x CPU |

Lighthouse CI numbers: performance **1.00** in all 6 runs; LCP **754 to 913 ms** (limit 1200); CLS **0.0000** in all 6; FCP equals LCP (908 ms home, 754 ms case study) because the heading and paragraph are visible at first paint since step 2.5; TBT 40 to 72 ms. LHCI's own assertion results: 0 failures.

**The LHCI config is a stand-in.** The plan says "see 3.5 config", which does not exist yet, so the run used a temporary config kept outside the repo that encodes the three gate thresholds (performance >= 0.95, CLS 0, LCP <= 1200 ms) against `npm run start`, using the container's Chromium. Step 3.5 should replace it. It runs on localhost, so it measures this build, not a deployed host (CDN, TLS, geography), and the container has no Arial (see step 2.7).

---

## Phase 3 updates (branch `upgrade/3-telemetry`)

Analytics ships behind `ANALYTICS_ENABLED` (default `0`) until an EU legal review confirms the ePrivacy Art. 5(3) position (EDPB Guidelines 2/2023).

### Step 3.1 Env schema

`env.ts` (repo root, alias `@/env`; there is no `src/`) imports `server-only`, defines a `z.strictObject` of `NODE_ENV`, `SITE_HOST`, `RATE_LIMIT_SECRET` (min 32), `UPSTASH_REDIS_REST_URL` (`z.url()`), `UPSTASH_REDIS_REST_TOKEN`, `CSP_ENFORCE` and `ANALYTICS_ENABLED` (enums `"0"`/`"1"`, default `"0"`), parses an explicit object of `process.env` reads, and exports it as `env`. `zod` and `server-only` are now direct dependencies. `rate-limit.ts` and `client-key.ts` read from `env`; no other server code reads `process.env` (`next.config.ts` and `env.ts` are exempt, as specified; `playwright.config.ts` is test tooling).

Decisions that go beyond the literal spec, each because of something found while testing:

- **Absent is optional, present is strict.** If the rate-limit variables were required, `build` and `start` would crash without them, which breaks local dev, the Playwright `webServer` and Lighthouse CI, and contradicts the fail-open design of step 1.6. So a missing value keeps the feature off (rate limiting disabled, one warning), while a value that is set and wrong (a 31-character secret, a malformed URL, `ANALYTICS_ENABLED=true`) throws. `NODE_ENV` defaults to `development`.
- **Blank means unset.** `KEY=` in a `.env` file arrives as `""`; without this, the shipped `.env.example` could not start the app.
- **Together or none.** `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and `RATE_LIMIT_SECRET` must all be set or all unset. A partial set would leave the limiter silently off while credentials look configured.
- **The `KV_REST_API_URL` / `KV_REST_API_TOKEN` fallback is removed** (it was never documented and is not in the schema).
- `SITE_HOST` and `ANALYTICS_ENABLED` are validated but nothing reads them yet.

**Consequence worth knowing: an invalid environment makes every route return 500, static pages included.** Next evaluates the proxy module on all requests and importing `env` throws there (a runtime check showed `/`, `/work/*` and the API all returning 500, with a clear ZodError in the log that never contains the secret). Failing at import is inherent to this pattern. To make it fail at deploy instead of for visitors, `npm run build` now runs `scripts/check-env.mjs` first (`check:env`), which imports `env.ts` and exits 1 with a short issue list. It is chained inside the `build` script, not a `prebuild` hook: `.npmrc` has `ignore-scripts=true`, which also suppresses npm `pre`/`post` hooks (a hook version silently did nothing until tested). It only validates the environment present at build time, so it cannot catch variables that differ at runtime, and a host that overrides the build command to plain `next build` skips it. It needs Node >= 22.6 (`--experimental-strip-types`).

Verified: a 15-case matrix of valid, blank and invalid configurations (no failing case echoes a secret); `import "server-only"` works inside `proxy.ts`; importing `@/env` from a client component fails the build (the first probe lived in an underscore-prefixed folder, which Next does not compile, so it proved nothing); the rate-limit suite passes 40 of 40 (38 existing, scenario E rewritten for the loud-failure behaviour, plus a partial-config case); `clientKey` still matches Node's own HMAC. The shipped `.env.example` validates as written.

### Step 3.2 Daily salt

`lib/telemetry/salt.ts` exports `dailySalt(day)` and a small `utcDay()` helper (there is no `src/`). One Redis round trip (a pipeline) does `SET salt:<day> <value> NX EX 172800`, reads the key back with `GET`, and checks its `TTL`. The first caller of a UTC day wins the `NX`, and every caller (including concurrent ones, on any instance) gets that winner's value. The salt is 32 random bytes from `crypto.getRandomValues`, returned as 43 base64url characters. Nothing calls it yet and analytics stays off (`ANALYTICS_ENABLED=0`); gating on that flag belongs to the callers.

**"Never persist a salt beyond 48 h"** is enforced, not just requested: `SET ... NX` does not touch an existing key's expiry, so a key that already exists with no expiry, or with a longer one, is corrected to 48 h (`EXPIRE`) before the salt is returned. Verified against a mini-Redis with a virtual clock: the key is alive at 47h59m and gone just after 48h; after expiry the same day gets a new, unrelated salt; a pre-existing key with no expiry and one with a 10-day expiry both end at <= 48 h.

Decisions:
- **Fails closed.** If Redis is not configured, slow (500 ms cap) or failing, it returns `null`, never a locally made-up salt, so callers must record nothing. One warning is logged, which never contains a salt. A key holding an unexpected value is neither returned nor overwritten.
- **`day` is validated** (a real calendar date, `YYYY-MM-DD`) and throws a `RangeError` otherwise, because it becomes part of a Redis key (`"2026-12-12 EX 1"`, `"../x"`, `"2026-02-30"` and embedded newlines are all rejected).
- **The stored value carries a `v1.` prefix.** The Upstash client deserialises values that parse as JSON, so a salt that happened to be all digits would come back as a number; the prefix also versions the format.
- **No in-process cache.** Each call is one round trip. A per-instance cache would have to be evicted by day to honour the 48 h rule; add it only if call volume needs it.
- Redis client creation moved from `rate-limit.ts` into a shared `lib/redis.ts` (`getRedis()`, no SDK retries). The rate limiter still fails open when it is null; the salt fails closed.

Verified: 27 checks against the mock (command shape `SET ... NX EX 172800`, 25 concurrent first-callers all returning one identical salt with one value stored, TTL guarantees, expiry, 10 invalid `day` strings, 28 days giving 28 distinct salts, no salt in logs) plus the unconfigured, refused, hanging (null after 520 ms), HTTP 500 and foreign-value scenarios. The rate-limit suite still passes 40 of 40. A mock was used because real Upstash is not reachable from this environment, so it has not been run against the real service.

### Step 3.3 Collector

`app/api/collect/route.ts` (POST) with pure helpers in `lib/telemetry/collect.ts`. Analytics is still off by default: with `ANALYTICS_ENABLED` not `1` the route returns 204 before parsing anything and makes no Redis calls. A 204 with no recording also results from `Sec-GPC: 1`, or a user agent matching `/bot|crawl|spider|headless|lighthouse/i`, or when Redis/`SITE_HOST` is unavailable (fail closed, via `dailySalt` returning null).

Body: `z.strictObject({ p: string <= 200 matching /^[\w\-/.~%]*$/, r: referrer host <= 100, optional })`, checked with the Phase 1 helpers (`assertSameOrigin`, then `parseJson`): 415 wrong content type, 413 over 16 KB, 400 bad JSON, 422 schema failure, 403 cross-origin or missing `Origin`, each as `{ error: code }`. Visitor = `base64url(SHA-256(salt|SITE_HOST|ip|ua)).slice(0, 16)`, with the IP from the same `x-real-ip` / `x-forwarded-for` rule as the rate limiter. One pipeline writes `HINCRBY pv:<day> <path> 1`, `PFADD uv:<day>:<path> <visitor>`, `HINCRBY ref:<day> <host> 1` (only for an external referrer) and an `EXPIRE` of 400 days (34,560,000 s) on every key touched. `<day>` is the UTC day, the same one the salt uses. `/api/collect` was already routed to the beacon rate limiter by `proxy.ts`.

**The key templates were cut off in the request, so these are assumptions:** `pv:<day>` (hash, field = path), `uv:<day>:<path>` (one HyperLogLog per path and day; a site-wide unique count is `PFCOUNT` over the day's `uv:` keys, which unions them) and `ref:<day>` (hash, field = referrer host).

Decisions beyond the literal spec, each to protect the data:
- **`p` is normalised to a real page.** It is client-controlled, so as written anyone could create unlimited hash fields and `uv:` keys, or put an identifier in a path. It is decoded, lower-cased, stripped of a trailing slash, and anything that is not `/` or `/work/<known slug>` is stored as `/other`. This also bounds the key space to 5 `uv:` keys per day.
- **`r` must be a host** (`[a-z0-9.-]`, no scheme, path, port or query), so a full referrer cannot be stored by mistake. It is lower-cased, `www.` is stripped, and the site's own host is not counted.
- **`env.ts`**: `ANALYTICS_ENABLED=1` now requires `SITE_HOST` and the Upstash variables, so switching analytics on without somewhere to count fails the build instead of silently doing nothing.
- A Redis write failure returns 204 and logs one warning, never a 500.

**Privacy sweep** (41 beacons with distinct IPs and user agents, including an `x-forwarded-for` one, then every stored key and value inspected, plus the server logs): no IP, no user agent text, no visitor hash outside the HyperLogLog, no query string, fragment or scheme; stored data is only integer counts, referrer host names and the salt; every counter key has the 400-day TTL and the salt at most 48 h. The hashes I computed independently with Node's `crypto` from the stored salt are exactly what the HyperLogLog received, so the formula matches the spec.

Verified: 62 checks against the real Next server with a mock Redis, covering the early-outs (7 bot UAs, GPC), exactly what is written, one counters pipeline, counting semantics (same visitor 3x gives 3 views and 1 unique; different UA or IP gives 3 uniques), 18 validation and status cases, and Redis failure. The rate-limit suite still passes 40 of 40. **Caveats:** the mock's HyperLogLog keeps its elements in a set so it can count, whereas real Redis stores only hashed register bits, so that part of the sweep covers everything except HLL contents; nothing has run against real Upstash; the server-side half exists but nothing sends beacons yet (no client script).

**Open point for the legal review:** the visitor hash is computed from IP and user agent, so processing still touches personal data momentarily even though nothing identifying is stored. Whether that falls under ePrivacy Art. 5(3) is the question the `ANALYTICS_ENABLED` gate exists for.

### Step 3.4 RUM endpoint

`app/api/rum/route.ts` (POST) accepts `text/plain` or `application/json` bodies of at most 8 KB, parses them as `z.array(z.strictObject({...})).max(10)` and writes one `console.log(JSON.stringify({ kind: "rum", ...metric }))` per metric, then returns 204. Nothing is stored.

**The metric fields were cut off in the request, so these are assumptions** (the Web Vitals shape): `name` (`CLS` / `FCP` / `INP` / `LCP` / `TTFB`), `value` (finite number, 0 to 10,000,000), `delta` (finite number, +/-10,000,000), `rating` (`good` / `needs-improvement` / `poor`), `id` (`[\w-]+`, at most 200; web-vitals' random per-page-load id, kept so repeated reports of one metric can be de-duplicated), `navigationType` (the six web-vitals values) and `path` (at most 200, `[\w\-/.~%]*`). The 200-character cap applies to the free-text fields (`id`, `path`); the enums are fixed short literals.

Decisions beyond the literal spec:
- **Gated like the collector.** The whole phase ships behind `ANALYTICS_ENABLED`, so with it off the route returns 204 before parsing anything; it also returns 204 for `Sec-GPC: 1` and bot user agents. An empty array logs nothing.
- **`path` is logged only after `normalizePath`**, the collector's helper, so a log line can only carry `/`, `/work/<known slug>` or `/other`, never an arbitrary client string.
- **Same-origin only** (`assertSameOrigin`). A `text/plain` POST needs no CORS preflight, so without this any other site could send spam to it. The rate limiter (`beacon`) already covers `/api/rum`.
- **`parseJson` gained optional `maxBytes` and `contentTypes`** instead of copying its bounded reader. Defaults are unchanged (16 KB, `application/json` only); the original 37 checks still pass, plus 12 new ones (49 in all).
- Errors use the Phase 1 shape: 415 wrong type, 413 over 8 KB, 400 bad JSON, 422 schema failure, 403 cross-origin or missing `Origin`, each as `{ error: code }`.

Verified against the real server with a mock Redis (49 checks): off by default; early-outs; `application/json` and `text/plain;charset=UTF-8` (what `sendBeacon` sends) both accepted; exactly one log line per metric with exactly the expected keys; 10 metrics logged, 11 rejected; the 8,192-byte boundary accepted and 8,193 rejected; 22 rejection cases log nothing; and a sweep of the output: no IP, no user agent, every line single-line valid JSON, control characters and an encoded newline cannot reach the log. The collector suite still passes 62 of 62.

**Not yet:** nothing sends beacons (no client script), and what consumes these log lines depends on the host.

## Step 3.5: client telemetry

`lib/telemetry/rum.ts` (plain module, no `'use client'`) queues Core Web Vitals from `web-vitals/attribution` in the compact shape `{ n, v, r, id, nt, p }` (CLS rounded to 3 decimals, everything else whole numbers) plus attribution per metric (INP, LCP, CLS only; strings cut to 120/200 characters and stripped of control characters). It flushes on `visibilitychange` to hidden and on `pagehide` with `sendBeacon`, falling back to a `keepalive` fetch. `trackPageview()` sends `{ p, r }` to `/api/collect`. `components/islands/RumReporter.tsx` imports the module after the window `load` event, starts it once, and counts one page view per pathname change.

Decisions and assumptions:
- **The 3.4 route contract changed.** 3.4 guessed Web Vitals' long names; the route now validates the compact keys from this step as a discriminated union on `n`. The collector is unchanged.
- **Island file is `RumReporter.tsx`**, PascalCase like the other islands, not the plan's kebab-case name.
- **Longest-script keys** (`longestScriptSourceURL`, `longestScriptInvoker`) are my names; the plan only gave the source fields. Script URLs lose query and fragment; cross-origin ones keep host and path.
- **Collector stays JSON-only**, so the page view goes as a typed `application/json` Blob; RUM batches go as `text/plain` strings.
- **Mounted only when `ANALYTICS_ENABLED=1` at build time** (pages are static, so the flag is baked in). With it off the web-vitals chunk is never requested. Global Privacy Control skips the download as well.
- **`p` is the pathname when the metric is reported**, so CLS/INP after a drawer navigation carry the drawer's path. Opening and closing the drawer each count as a page view.
- **Referrer** is sent as a bare lower-case host, only on the first page view, and omitted when it equals the site host.
- **No cookies, localStorage, sessionStorage, IndexedDB or Cache storage** are used by this code. The theme toggle's existing `theme` localStorage write is user-initiated and predates this phase; flagging it for the legal review.

Verified (mocks only, real Upstash is unreachable here): 40/40 unit checks (rounding, attribution, truncation, paths, referrer, chunking); 63/63 RUM route checks; 31/31 real-browser checks on the ON build (one `{p,r}` beacon, no RUM before hide, page views `/` → `/work/editorial-storefront` → `/`, empty storage and cookie jar, batches ≤10 and ≤8 KB, Redis counters, GPC sends nothing and downloads nothing, bot UA records nothing) and OFF build (nothing sent, chunk never fetched). Playwright 32/32 on the default build.

Limits of the test: Playwright cannot read Blob beacon bodies, so bodies were recorded by wrapping `sendBeacon` in the page, while method and content type were checked on the wire. The hide was a synthetic `visibilitychange`, not a real navigation (Playwright does not report beacons sent during unload); the `pagehide` listener shares the same `flush`.

## Step 3.6: Server-Timing

`lib/telemetry/server-timing.ts` exports `ServerTiming` with `measure(name, fn)` (sync or async; records `name;dur=x.x` in milliseconds, also when `fn` throws), `header()` (entries joined with `, `) and a small `applyTo(headers)` helper that sets `Server-Timing` only when something was measured. Metric names are sanitised to HTTP tokens.

Used in dynamic route handlers only, and only where there is per-request work: `/api/collect` reports `parse`, `salt`, `hash` and `redis`. `/api/rum` and `/api/csp-report` do a single parse and a log line, so I left them alone rather than add noise.

Decisions:
- **Early 204s and the cross-origin 403 carry no header**: they do no timed work.
- **The header is visible to the caller**, which is the page's own beacon. It exposes step durations only: no keys, hashes, salt or paths. Names are fixed literals.
- Not used for static pages or `proxy.ts`.

Verified against the real server with a mock Redis: the success path returns all four entries in order; a 422 returns `parse` only; the 403, the Sec-GPC 204 and both static pages return no header; collector suite still 62/62; Playwright 32/32; tsc, lint and build clean.

## Step 3.7: CI gates

`lighthouserc.json` (no preset; `npm run start`, ready pattern `Ready`, 3 runs per URL, filesystem upload to `.lighthouseci/`, which is git-ignored) and `.github/workflows/quality.yml` (`on: pull_request`, `permissions: contents: read`, steps in the requested order).

**Assumptions where the request left blanks:**
- **Assertions** (error level, `median-run`): performance ≥ 0.9, accessibility ≥ 0.95, best-practices ≥ 0.95, SEO ≥ 0.95, LCP ≤ 2500 ms, CLS ≤ 0.01, TBT ≤ 200 ms. Gate 2 measured performance 1.00, LCP under 1 s, CLS 0, so these have headroom for CI noise. Tighten once CI history exists.
- **URLs**: the four content routes. The deliberate 404 is left out because Lighthouse fails a run whose document answers non-200 (Playwright covers the 404 page).
- **`@lhci/cli` version**: `0.17.0`, the current release when written. `--no-sandbox` is passed to Chrome for the runner.
- **Pinned actions** (commit SHAs, tag in a comment): `actions/checkout` v7.0.1, `actions/setup-node` v7.2.0, `actions/upload-artifact` v7.0.2 (an extra step, on failure only, so reports can be downloaded). Tag-to-SHA taken from `git ls-remote`; verify them if your policy requires it.
- **Node 22**, `npm ci` (the lockfile's package manager), `.npmrc` applies (`ignore-scripts=true`).
- **Headers step** starts `npm run start` in the background, waits up to 60 s for `/`, runs `check:headers`, and stops the server on exit.
- Playwright runs with `--trace off`. Its `webServer` starts and stops its own server.

**A real defect found by the gate and fixed:** Lighthouse best-practices scored 0.92 on every route because Chrome logs a console error: `upgrade-insecure-requests` is ignored in a report-only CSP. `buildCsp` now takes `enforce` and includes that directive only when the CSP is enforced (`CSP_ENFORCE=1`); `next.config.ts` passes it. Best-practices is now 1.0 again.

Verified locally (the workflow itself cannot run here): `lhci autorun` 12 runs, all assertions pass, and it failed correctly at 0.92 before the fix; `npm audit --audit-level=high` 0 vulnerabilities; `check:headers` 9/9; Playwright 32/32; tsc, lint, build clean; YAML parses.

**Risk:** the visual baselines were captured in this Linux container. If CI's Chromium or fonts render differently, the first CI run may show pixel diffs; regenerate baselines on CI in a separate commit, not with an implementation change.

## Step 3.8: privacy test

`tests/quality.spec.ts` gained a `privacy` block: for each of the five routes (including the 404), after `networkidle`, `context.cookies()` must equal `[]` and `localStorage.length + sessionStorage.length` must be 0. A sixth test writes a cookie and a localStorage item and checks the same probes see them, so the assertions cannot pass because they are broken.

Decisions:
- **The default build runs with analytics off**, so a plain `npx playwright test` proves only that the site itself stores nothing. I also ran the block against a build with `ANALYTICS_ENABLED=1` (mock Redis): 12/12 passed while the collector recorded the page views (`pv:` counters for every route), so the telemetry client stores nothing either. CI does not do this second run yet; add an analytics-on build to the workflow if you want it enforced there.
- **IndexedDB and Cache storage are not in this test** (not requested); `client-e2e` checks them for the telemetry path.
- The theme toggle writes `theme` to localStorage only after a click, so the pages pass on load. Using the toggle is outside this test.

Verified: 12/12 (6 tests × 2 projects) on the default build and on the analytics-on build; the full suite is 44/44; tsc, lint and build clean. The `.next` directory was rebuilt with the default settings afterwards.

## Phase 4

### Steps 4.1–4.2: shader accent, skipped

The plan makes the shader optional ("only where the design has a slot for it, otherwise skip 4.1–4.2"). The design has no slot for it, and adding one would break two written rules:
- `DESIGN.md`: "Depth comes from three solid planes plus 1px hairlines. No gradients, glows, orbs…". The required CSS-gradient poster is itself a gradient.
- `.claude/skills/studio-portfolio-craft/SKILL.md` ban 1: gradients and glowing or blurred orbs.

No page has a reserved visual area for a decorative canvas either; the hero and project visuals are typed content slots. So `@webgpu/types`, `ShaderAccent`, `shader.worker.ts` and the "Pause motion" toggle (which only exists for the shader) were not added. If a shader slot is wanted later, `DESIGN.md` and the skill need changing first, and the plan's gate (reduced motion, save-data, device memory, OffscreenCanvas) can be used as written.

### Step 4.3: global a11y CSS (conflicts with existing code, resolved without rewriting it)

The skip link, `<main id="main">`, a reduced-motion block for the hero, a focus ring and `[id] { scroll-margin-top }` already existed, so the four requested rules were adapted, not pasted:
- **`:focus-visible { outline: 2px solid currentColor }` was not added.** The design's focus ring is a two-part `box-shadow` (`DESIGN.md`); an outline on top would draw a second ring. Instead the existing rule's `outline: none` became `outline: 2px solid transparent; outline-offset: 3px`: unchanged on screen, but in forced-colors (Windows High Contrast) the box-shadow is removed and this outline is painted in a system colour. Measured with Playwright forced-colors emulation.
- **`html { scroll-padding-top }` was not added.** Every `[id]` already has `scroll-margin-top: header + 1rem`, and padding plus margin stack, which would double the anchor offset.
- **`.skip-link` CSS was not added.** The existing "Skip to content" link is token-styled with Tailwind classes (hidden by `-translate-y-20`, shown on focus), so a second class would fight it. No second link was added.
- **Added:** `tabIndex={-1}` on the existing `<main id="main">` (so the skip link actually moves focus), `#main:focus-visible` with no ring (a ring around the whole page is noise), and the requested global reduced-motion block (0.01 ms, one iteration). It sits after the hero's own reduced-motion rules; their `animation-name`/`animation: none` still apply.

Verified: Tab → "Skip to content" on screen with ring; Enter → focus on `main`, no ring; forced-colors outline painted; with `prefers-reduced-motion` no element has an animation or transition over 0.01 ms; Playwright 44/44.

### Step 4.2 (focus management with Lenis)

`components/islands/anchor-focus.tsx` (the shader step numbers are unused, so this is the plan's 4.2 as sent): `AnchorFocus` (document click listener for `a[href^="#"]`, skipping modified, non-primary, `target`, `download` and unknown-id clicks) and an exported `goToAnchor(lenis, target)`. Mounted inside `SmoothScroll`. `--header-h-px` (93px / 65px, same breakpoint as `--header-h`) was added to `globals.css`; the header itself is unchanged.

Deviations from the literal spec, each to keep behaviour identical:
- **Offset.** Lenis already subtracts the target's `scroll-margin-top` (header + 1rem), so a plain `-headerHeightPx` landed 81 px too low (measured: target top 146 px instead of 81 px). The offset is `-max(0, header − scroll-margin)`, which is 0 here and still correct if a target has no margin.
- **History is pushed at the click, not in `onComplete`.** The old code did that, and waiting broke "click then Back" mid-glide (Back left the page: measured) and would never record the hash if the user interrupts the scroll. Focus still waits for `onComplete`.
- **Existing `AnchorLink`** (header and hero links are `/#id`, which the `a[href^="#"]` selector cannot match) now calls `goToAnchor`, so those links also get focus management. It no longer needs Lenis: without it (reduced motion) it uses `scrollIntoView` + focus instead of a plain Next navigation.
- **Lenis `anchors: true` turned off**, so Lenis does not also handle `#` links.
- The skip link (`#main`) now goes through this path as well: scrolls to the top, focuses `main`.

Verified in a real browser (desktop, mobile 390 px, reduced motion): focus lands on the target, `tabindex="-1"` set, hash and one history entry added, clicking the same link twice adds none, target sits just under the header (81 px desktop, 109 px mobile, same as before); ctrl-click, `target=_blank` and unknown ids are left alone; the earlier anchor-scroll suite matches its baseline for every scenario (final positions, no reversals, history entries). Playwright 44/44; tsc, lint, build clean.

### Step 4.4: WCAG 2.2 AA

Audited with axe-core 4.x (tags wcag2a, wcag2aa, wcag21a/aa, wcag22aa, best-practice) on all five routes plus the open drawer, light and dark, desktop (1440) and mobile (390), then manual checks for what axe cannot decide. axe was run from outside the repo (not added as a dependency).

**axe found three issues, all fixed with no visual change:**
- `label-content-name-mismatch` (2.5.3, serious): the drawer's Close button was labelled "Close case study drawer" while showing "Close [Esc]". The `aria-label` is gone; the visible "Close" is the name, `[Esc]` is `aria-hidden`, and `aria-keyshortcuts="Escape"` announces the key. Markup is one `<span>` so the flex gap is unchanged.
- `aria-allowed-role`: `role="dialog"` on an `<aside>`. The element is now a `<div>` (no styles depended on the tag).
- `heading-order`: case study beat headings were `<h3>` under the page's `<h1>`. They are `<h2>` on the case page and `<h3>` in the drawer (under its `<h2>`); same class, so identical look.
After the fixes axe reports 0 violations. Its "needs review" items for colour contrast were checked by hand below.

**Manual checks:**
- **1.4.3 text contrast**: computed for every visible text node in both themes and both sizes: 0 failures, so no colour was changed. Lowest pair: muted on canvas 6.56:1 light, 9.53:1 dark.
- **1.4.11 non-text contrast**: focus ring (accent) on canvas 5.21:1 light / 6.82:1 dark; on the elevated plane 5.74 / 5.98. Passes. Judgement call: the 1px `border-strong` on the Copy email button and the secondary hero button is 1.88:1 light / 1.75:1 dark. Both buttons carry a visible text label, so the border is not needed to identify them (WCAG 2.2 Understanding 1.4.11), and no axe rule reports it, so it is unchanged. Making the border 3:1 would change the design; say so if you want it.
- **2.4.11 focus not obscured**: real failure. Shift+Tab to the first project card and to a case-study row left them under the sticky header (focus at viewport y = 0, header 65/93 px). Fixed with `scroll-margin-top: header + 1rem` on links, buttons, inputs, summaries and tabindex elements inside `main` and `footer`. Shift+Tab sweep (280 steps, desktop and mobile, home and case page): 0 obscured. **Not done as `html { scroll-padding-top }`**, as the table suggests: it applies to the header's own links too, so focusing "Work" while scrolled to 2000 px jumped the page to 626 px (measured). It would also stack with the existing `[id]` scroll-margin on anchors.
- **2.5.8 target size**: every link, button and field is at least 24×24 px (measured; in practice 44 px); nothing to enlarge.
- **2.5.7 dragging**: no drag interaction exists (no sliders, carousels, sortable lists; the drawer closes by button, scrim or Esc). Nothing to add.
- **2.2.2 pause, stop, hide**: no autoplay, marquee or infinite animation. The hero entrance is one short CSS animation that does not repeat, and Lenis is off under reduced motion. The pause control belonged to the skipped shader (4.1), so none was added.

Regression checks: the anchor scroll suite matches its baseline in every scenario (final positions, no reversals, one history entry), the 4.2 focus checks pass in all three modes, Playwright 44/44, tsc, lint and build clean.

### Step 4.5: SEO

**Metadata** (every route has `metadataBase` from `site.url` via the root layout, a unique title and description, and a canonical):
- Home: canonical `/` (set in `app/page.tsx`, not the layout, so the 404 does not inherit it).
- Work pages: already had title, description and canonical; now also `siteName`, `locale`, a Twitter block and the social image (a page-level `openGraph` replaces the layout's, which dropped the image).
- 404: own title and description and `robots: { index: false }`; no canonical.
- Checked on the running build: five distinct titles and descriptions, canonical equals the route on every 200.

**`app/sitemap.ts` / `app/robots.ts`** both read `data/portfolio.ts` (`site.url`, `projects`), so a new project is listed with no extra step. The sitemap has no `lastModified`: the content has no dates, and none are invented. `robots.ts` names 13 AI crawlers (GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot, Claude-User, PerplexityBot, Perplexity-User, Google-Extended, Applebot-Extended, CCBot, Meta-ExternalAgent, Bytespider), each with allow `/` and disallow `/api/`; `// DECISION` comment says allow is the default and how to opt one out. Both build as static (`○`).

**Social card**: `app/opengraph-image.png` (1200×630, static) + `opengraph-image.alt.txt`, generated by `scripts/build-og-image.mjs` from the site's own fonts, tokens and the text in `site`. One card for all routes (a per-project card would need a dynamic route or 'use cache'). Build output lists it as static; sharing a link never runs server code.

**JSON-LD**: `components/seo/json-ld.tsx` (Server Component; escapes `<` and U+2028/2029) and `lib/seo/schema.ts` (the data).
- Root layout: `Organization` (`/#org`, Savriol) + `WebSite` (`/#website`, `publisher` → org) + the founder `Person` (`/#person`), linked by `@id` (org `founder` → person, person `worksFor` → org). Ids are absolute (`site.url` + `/#org`), not the bare `/#org`, so they resolve from any page.
- Project pages: `CreativeWork` with `creator: { "@id": org }`.
- **Replaces the graph that was in `app/page.tsx`** (Person + ProfessionalService `/#studio` + CreativeWorks). The studio node is now the `Organization`; project works moved to their own pages. Dropped `areaServed: "Worldwide"`, which is not in the content ("invent no values").
- **No project page emits a CreativeWork yet**: all three projects are `sample: true`, and CONTENT_BRIEF.md excludes samples from JSON-LD. The builder returns null for them; a unit check with `sample: false` produces the expected node. Set `sample: false` and it appears.

Verified: tsc, lint, build clean; HTML of all five routes (title, description, canonical, og:image, robots, JSON-LD parses, no sample project in the graph); robots.txt and sitemap.xml content; headers 9/9; Playwright 44/44; Lighthouse CI all assertions pass (SEO ≥ 0.95).

Open item: `site.url` is still the `[SLOT]` placeholder `https://savriol.com`, so canonicals, sitemap and JSON-LD point there until the real domain is set.

## Cross-cutting hardening (branch `chore/hardening`, cut from `upgrade/4-gpu-a11y`)

**Compiler options** (`tsconfig.json`, each turned on alone first; errors per option): `noUncheckedIndexedAccess` 11, `exactOptionalPropertyTypes` 6, `noPropertyAccessFromIndexSignature` 13, and 0 for `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `useUnknownInCatchVariables` (already part of `strict`) and `verbatimModuleSyntax`. All 8 are on. Every fix keeps runtime behaviour: `?.` on `split(";")[0]` (always defined), bracket access for `process.env` keys, `getSectionIndices` and `getNextProject` typed precisely, `| undefined` added to optional props that already received `undefined` (the RUM payload drops it in `JSON.stringify`), the focus-trap guard in the drawer. `typedRoutes: true` is on; a bad `<Link href>` now fails `tsc` (checked with a throwaway file).

**ESLint** (`eslint.config.mjs`, flat): `strictTypeChecked` with `projectService` (TypeScript files only), jsx-a11y strict rules, `no-unsanitized`, Next core-web-vitals, plus the requested rules. Path mapping: the repo has no `src/`, so the exemptions are `components/seo/json-ld.tsx`, and for `process.env`: `env.ts`, `next.config.ts`, `lib/security/**`, `lib/telemetry/**`, `app/api/**`. **Added exemption: `playwright.config.ts`** (reads `CI`; test-runner config, not app code).
Decisions where the strict sets disagreed with existing code:
- `jsx-a11y/no-redundant-roles` is configured to allow `role="list"` on `ul`/`ol` (and `navigation` on `nav`). The explicit role is deliberate: Safari/VoiceOver drops list semantics from lists styled `list-style: none`.
- `restrict-template-expressions` allows numbers (SVG path strings, sizes).
- One `eslint-disable` for `execCommand` (deliberate fallback where the Clipboard API is missing) and one for the hover-preview `onPointerLeave`/`onBlur` on the work list (they only clear a decorative preview).
- Fixes: braces on 16 arrow shorthands that returned void (auto-fixed), zod `message` → `error` (same text; verified by the env matrix), removed `.finite()` (zod 4 already rejects infinities), `async` dropped from `rewrites`/`headers` in `next.config.ts` (now return promises), the non-null assertion in `anchor-focus.tsx`, and the switch in `compact()` lists FCP and TTFB instead of `default`.
- `eslint-plugin-jsx-a11y` is a direct dev dependency; its peer range stops at ESLint 9, so `package.json` has an `overrides` entry pointing its `eslint` at the project's. Its plugin object is registered by `eslint-config-next`, so only the strict rule set is added.

**CI** (`.github/workflows/static-analysis.yml`, pull_request, `contents: read`, actions pinned by SHA):
- CodeQL `javascript-typescript` (needs `security-events: write` on that job only).
- Semgrep 1.189.0 with `p/nextjs`, `p/react`, `p/secrets`, `--error`.
- osv-scanner v2.7.1 built with `go install`, `--lockfile=package-lock.json` (the lockfile path was blank in the request).
- gitleaks v8.30.1 from the release tarball with its sha256 checked, `detect` over full history. (`go install` fails for gitleaks: its module declares an older path. The Action was not used: it needs a licence for organisations.)

**Not verifiable here:** CodeQL and Semgrep need GitHub / the Semgrep registry; osv-scanner parsed the lockfile (455 packages) but api.osv.dev is blocked from this container. gitleaks ran locally: 39 commits, no leaks.

Gate: `tsc`, lint, build clean; Playwright 44/44 (the 5 CSP/axe/focus tests from 4.6 are in a stash on `upgrade/4-gpu-a11y`, not on this branch); collector 62/62, RUM route 63/63, rate limit 40/40, RUM client 40/40, Server-Timing and the env matrix unchanged.

## Phase 3.1: per-IP and per-action rate limits

Extended `lib/security/rate-limit.ts` (there is no `src/`; the plan's `src/server/security/` path maps here) rather than adding a second limiter. New sliding-window limiters, all on the shared `ephemeralCache` and 400 ms timeout: `intake` 5/10 m per hashed IP, `intake-global` 200/1 m, `admin-mutation` 60/1 m per user id, `admin-api` 120/1 m per user id, `webhook` 300/1 m per provider, `cron` 12/1 m global. The old `contact`, `beacon` and `api` limiters are unchanged and still drive `proxy.ts`.

- `applyLimit(name, key)` throws `AppError` `RATE_LIMITED` (429, `retryAfter` seconds) when over the limit. If Redis errors or times out, `intake` and `intake-global` throw `UNAVAILABLE` (503, `Retry-After: 30`); all other limiters fail open. With Redis **not configured**, intake fails open in development and test (so local work does not need Upstash) and **closed in production**.
- `lib/errors.ts`: `AppError` and `jsonError`. A `RATE_LIMITED` response carries `Retry-After`, `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` (delta-seconds).
- `app/api/inquiries/route.ts` is a **stub**: per-IP then global limit, then body validation (400), then 501. No Turnstile, storage or email yet. It exists so the limits have a real route. It deliberately has no same-origin check yet, so it can be exercised with curl.
- `proxy.ts` skips `/api/inquiries` (`isSelfLimited`): its generic limiter double-counted and its `RateLimit-*` headers overwrote the route's.
- **Not wired, because the surfaces do not exist yet:** admin Server Actions, `/api/admin/**`, webhooks, cron, Better Auth (2.9). Call `applyLimit("admin-mutation" | "admin-api", userId)`, `("webhook", provider)`, `("cron", "global")` when they land.

Verified against a real `redis-server` behind a small Upstash-REST adapter (real Lua sliding-window script, not a mock of the limiter): seven POSTs gave `400 400 400 400 400 429 429`, the 429 carrying `Retry-After`, `RateLimit-Limit: 5`, `RateLimit-Remaining: 0`; with Redis stopped, intake answered 503 `Retry-After: 30` while `/api/rum` still passed. Not run against real Upstash.

## Phase 3.2: Origin, Fetch Metadata and CSRF

- `lib/security/origin.ts` (`assertSameOrigin`, `isOriginExempt`): `Origin` must equal the `APP_URL` origin (development and test also accept `http://localhost:3000`; `Origin: null` never matches). With no `Origin`, `Sec-Fetch-Site` must be `same-origin` or `none`. Otherwise `AppError` `FORBIDDEN_ORIGIN` (403, body `{"error":"forbidden_origin"}`). Exempt: `/api/webhooks/**`, `/api/cron/**`, `/api/auth/**`. It is a different function from `assertSameOrigin` in `request.ts`, which compares `Origin` to `Host` and still serves `/api/rum` and `/api/collect`.
- New optional env var `APP_URL` (with scheme, validated by `env.ts`, in `.env.example`). Unset in production, every request carrying an `Origin` is refused, with one warning. A request with no `Origin` is still decided by `Sec-Fetch-Site`, as specified.
- Applied to `/api/inquiries` (first check, before the rate limits). `/api/admin/**` does not exist yet: call `assertSameOrigin(request)` first in each handler.
- `next.config.ts`: `experimental.serverActions.allowedOrigins = [host of APP_URL]` (confirmed in the installed Next 16.5.1: the key is under `experimental`). It reads `process.env.APP_URL` directly because `next.config` cannot import `env.ts`. `bodySizeLimit` is left at the 1 MB default. There are no Server Actions yet, so this is unexercised beyond the build accepting it.
- `proxy.ts`: for non-GET/HEAD/OPTIONS requests to `/api/**` outside the exempt paths, `Sec-Fetch-Site: cross-site` gets an early 403, and every such response (403, 429, pass-through) gets `Vary: Origin, Sec-Fetch-Site`. The beacon routes (`/api/rum`, `/api/collect`, `/api/csp-report`) are covered too; browsers send their reports same-origin, but this has not been checked in a real browser.
- `applyClientLimit(name, request)` replaces the route's direct `clientKey` call: a missing `RATE_LIMIT_SECRET` now behaves like missing Redis (open in dev, closed for intake in production) instead of a 500. This fixes the wart noted in 3.1.

Verified with curl against `next dev` on :3000 and `next start` with `APP_URL=https://savriol.com`: evil origin 403; `Sec-Fetch-Site: cross-site` 403 (from the proxy); no `Origin` and no `Sec-Fetch-Site` 403; `Origin: null` 403; `same-site` without `Origin` 403; the allowed origin, and no-`Origin` with `same-origin` or `none`, reach validation (400); in production `localhost:3000` and `savriol.com.evil.example` are 403; a cross-site POST to an exempt path is not blocked; GET is untouched. **The "real form submits (201)" check could not be run:** there is no form, and `/api/inquiries` is still a stub that returns 400 or 501.

## Phase 3.3: CSP alignment and injection sinks

**CSP.** `lib/security/csp.ts` gains a `scriptSrc` option and `integrationSources()`, the only route by which integrations can widen the policy: `TURNSTILE_SITE_KEY` set → `https://challenges.cloudflare.com` in `script-src` and `frame-src`; `R2_ENDPOINT` → `connect-src`; `R2_PUBLIC_BASE_URL` → `img-src` (each reduced to an https origin; a malformed or non-https value throws). All three are new optional vars in `env.ts` and `.env.example`; `next.config.ts` reads them directly. None of these integrations exists in the code yet, so they are opt-in rather than hard-coded: with none set the header is **byte-identical** to before, and with all three set the diff is exactly those four lines. No `'unsafe-*'` was added; `'unsafe-eval'` remains dev-only, so a production admin needs none. The CSP also stays report-only (`CSP_ENFORCE=0`).

**Browser check (production build, headless Chromium, `securitypolicyviolation` events).** Routes that exist: `/` 26 inline-script and 1 inline-style violations; the three case studies 23 to 24 and 1, plus 2 Trusted Types reports each. Those numbers match the ADR's table for the inline scripts. The 2 Trusted Types reports are Turbopack's runtime assigning `script.src` for lazy chunks; the identical pair appears on the build from before this step, so they are pre-existing (the ADR's "0" predates them or measured a different path). Nothing is blocked, since the policy is report-only. **Not fixed, on purpose:** the inline-script violations are the open decision in `ADR-csp.md` (hashes, nonce, `'unsafe-inline'` or stay report-only), and the only "fix" within this step's rule (no `'unsafe-*'`) is that decision itself. `/admin/login`, `/admin/media` and the contact *form* do not exist (404; the contact section has links only). The parked Playwright CSP test is not in the repo (see the ADR appendix), so it was not run.

**Links.** Case-study content is plain React text nodes; there is no markdown or HTML rendering. The only places content becomes an `href` (case-study live/demo/repo links, the contact channels, the booking CTA) now go through `safeHref` in `lib/security/href.ts`: `z.url()` restricted to `https:` and `mailto:`, plus rejection of whitespace and control characters, embedded credentials and a bare `mailto:`. A failing value hides the link (booking falls back to `#contact`). `externalLinkProps` supplies `target="_blank" rel="noopener noreferrer"` for non-mailto links, in one place. Checked on 16 inputs (`javascript:`, any-case `JAVASCRIPT:`, `data:`, `http:`, `//host`, paths, newline smuggling, credentials, empty).

**Lint.** `no-restricted-syntax` now bans `sql.raw` (member and `sql["raw"]` forms) with an empty allowlist, and `dangerouslySetInnerHTML` outside `components/seo/json-ld.tsx`; that file's override re-applies the `sql.raw` ban. Both bans were confirmed to fire on probe files. `no-eval`, `no-implied-eval` and `no-new-func` were already on.

**Sink search.** `sql.raw`, `new Function`, `eval(`, `innerHTML`, `insertAdjacentHTML`, `document.write` and interpolated-SQL patterns: no matches in `app`, `components`, `lib`, `data` or the root config files. There is no `src/` and no database code yet.

## Phase 3.4: structured logging and request ids

- **Dependency:** `pino` 10.4.0, exact (the current stable). No transport and no `pino-pretty`: output is JSON lines on stdout.
- **`lib/log/logger.ts`** (server-only; there is no `src/`): `logger`, `child(requestId)` and `requestLog(request)`. Options as specified (`service: "savriol"`, ISO timestamps, censor `[redacted]`), level from the new `LOG_LEVEL` env var (default `info`). **Redaction paths were widened:** pino's `*` matches exactly one segment, so the specified `*.email` redacts `{ user: { email } }` but not `{ email }` or `{ a: { b: { email } } }`. Every key is therefore covered at the top level and one and two levels down, plus `req.headers.cookie` and `req.headers.authorization`. **Consequence:** `message` is a redacted key, so a serialised error loses `err.message`; log `{ errorName, code }` instead.
- **`proxy.ts`:** keeps a caller's `x-request-id` if it matches `^[A-Za-z0-9-]{16,64}$`, otherwise sets `crypto.randomUUID()`; the id goes on the forwarded request headers (for `requestLog`) and on the response. It also logs refused cross-site mutations and 429s with the id. **The matcher is widened** from `/api/:path*` to pages and `/api` (excluding `_next/static`, `_next/image` and any path with a file extension), because the verification asks for the header on `/`. This reverses the earlier deliberate decision to keep the proxy API-only (step 1.x notes above). Cost: the proxy now runs on every page request; the pages stay static, and all the origin, Fetch Metadata and rate-limit logic still applies to `/api/*` only (a page POST, such as a Server Action, is not limited by it). A CDN that caches HTML will cache the id too, so ids repeat there.
- **Console removed** from `app/api/**`, `lib/security/**`, `lib/telemetry/**` and `proxy.ts`: the RUM line, CSP reports (still sampled at 20%), the warn-once guards (collect, telemetry salt, rate limit, origin, proxy). Those that run inside a request carry its `requestId`; process-level ones (the salt and rate-limit guards, which warn once with no request in scope) carry a `component` field instead. `/api/inquiries` now logs rejections as `{ route, code }` only, never the body, address or error message.
- **ESLint:** `no-console: error` for `lib/**`, `app/api/**`, `proxy.ts` and `env.ts` (the plan's `src/server/**`). Confirmed to fire in `lib` and `app/api`, and not in `components`. `scripts/*.mjs` keep their console output: they are CLI tools.

Verified against `next start`: `x-request-id` present on `/`, a 404 page and API responses, absent on `/robots.txt` and `/icon.svg`; a valid id is kept (16 and 64 characters), and ids that are too short, too long, or contain `_` or a space are replaced; the id in the log lines equals the id forwarded; with `{"email":"leak@example.com","name":"Secret Name"}` posted to `/api/inquiries` and an email nested in a CSP report, neither value appears in the log (a nested one logs `[redacted]`); the step 3.1 and 3.2 results are unchanged (`400 ×5, 429 ×2`; cross-site and evil origin 403). Playwright 44/44. The `tsx` check from the plan needs `NODE_OPTIONS=--conditions=react-server`, because `server-only` throws under a bare `tsx`.

## Phase 3.5: error reporting

- **`lib/log/report.ts`** (there is no `src/`): `reportError(error, context)` writes one `logger.error` line (`event: "server_error"`) with `errorName`, `digest`, `path` (no query string), `method`, `routeType`, `requestId` and the stack **frames only**; the stack's leading `Name: message` lines are dropped because a message can carry user input. No body, header, cookie or message is ever logged. Context values are validated against short patterns before use. It never throws. `reportRequestError(error, request)` is the same for a route catch block.
- **Vendor hook:** with `SENTRY_DSN` set (new optional https URL in `env.ts` and `.env.example`) **and** `@sentry/nextjs` installed, the error is also sent with the same safe values as tags. The package is loaded through a variable specifier (`webpackIgnore` / `turbopackIgnore`), so nothing is bundled and nothing is added to `package.json`: install the package and set the DSN. `Sentry.init` is called lazily once with `sendDefaultPii: false` and no tracing. The error object itself, message included, goes to the vendor, which is what a vendor is for. If the DSN is set but the package is missing, one warning is logged and logging continues. **One `eslint-disable no-unsanitized/method`** covers that import (the specifier is a constant). Tested only against a throwaway stub package, not the real SDK.
- **`instrumentation.ts`:** `onRequestError` (typed with `Instrumentation.onRequestError`), Node runtime only, passes `request.path`, `method`, `context.routeType`, the error's `digest` and `x-request-id`; headers and body are never forwarded. `instrumentation.ts` is added to the `process.env` allowlist for `NEXT_RUNTIME`.
- **Caught errors:** there is no service layer yet; the three route catch blocks that turned unknown errors into a bare 500 (`/api/inquiries`, `/api/rum`, `/api/collect`) now call `reportRequestError` and return `AppError("INTERNAL")` (a new code, 500, same `{"error":"internal"}` body). A caught error never reaches `onRequestError`, so each is reported once. `jsonError` itself cannot report (no request); anything that calls it with an unknown error must report first. The `rum` and `collect` warn-once guards for "unexpected error" are gone: every unexpected error is now reported.
- `REQUEST_ID` moved to `lib/log/request-id.ts` so the proxy and the reporter share one definition.

Verified on a production build with temporary routes and a temporary page (all removed, none committed). A route that throws after reading a body containing an email, with a cookie, an authorization header and a secret in the query string: **one** structured line, `requestId` as sent, `routeType: "route"`, no body, cookie, query or message in it. A caught-and-converted error: one line, response `{"error":"internal"}` with 500. A server component that throws after `headers()`: one line with `digest` (`2106825486`) and `routeType: "render"`. **Route-handler errors have no `digest`:** Next assigns one to render errors only; the field is simply absent there. With the stub package: `init` once and a `captureException` per error with only the safe tags. With the package absent: three errors, three log lines, one loader warning.

**Known leak, not ours:** for an error that *escapes* a route handler, Next itself prints `⨯ Error: <message>` plus the stack to stderr, unstructured and unredacted, before `onRequestError` runs. This is framework output and cannot be filtered from application code. It means an uncaught error whose message contains user input reaches the host's logs through that line; keep messages free of user input, and catch and convert errors in handlers that touch request data (as the three routes now do).

## Phase 3.6: resilience utilities

`lib/resilience.ts` (there is no `src/`). Pure: no env, logger or I/O, so the unit tests planned for 4.2 can import it directly.

- **`withTimeout(promise | (signal) => promise, ms, parent?)`** uses `AbortSignal.timeout`. A function form receives the signal, so a `fetch` is really cancelled; a bare promise can only be abandoned. Rejects with `TimeoutError`; a `parent` signal (the request's own) aborts early with its reason. It also holds a ref'd timer: `AbortSignal.timeout`'s own timer is unref'd, so with nothing else pending a hung promise let the process exit silently instead of timing out (found by the first test run; invisible inside a server, which has open sockets, but real for scripts and cron).
- **`retry(fn, options)`**: `attempts` 3, `baseMs` 200, `maxMs` 2000, full jitter (`backoffMs` = uniform in `[0, min(maxMs, baseMs·2^(n-1))]`). Rethrows the last error; stops on an aborted signal, on `CircuitOpenError`, or when `retryOn` says no. **Rule 3 is a type rule:** the options must carry `idempotent: true` or an `idempotencyKey`, and `retryOn` is required (no blind default). The key is passed to every attempt unchanged. Confirmed with `@ts-expect-error` probes: no safety, no `retryOn`, and `resend` without a key each fail to compile.
- **`CircuitBreaker` / `breakerFor(provider)`**: opens after 5 consecutive failures for 30 s; then exactly one half-open trial (concurrent callers get `CircuitOpenError`); success closes, failure re-opens for another 30 s. `isFailure` lets errors that are our fault (a 4xx from bad input) not count. **In-memory per process:** on serverless each instance trips on its own.
- **`callProvider(provider, fn, options)`** = breaker around retries around a per-attempt timeout; a call that fails after its retries counts as **one** breaker failure. Policies in `POLICIES`: `turnstile` 3.5 s, no retry; `resend` 3.5 s, 2 retries, **requires** `idempotencyKey` (type-enforced); `r2` 5 s, 2 retries, reads (HEAD/GET) only. Default `retryOn`: timeouts and `status`/`statusCode` in 408, 425, 429, 500, 502, 503, 504.
- **Not applied:** there is no Turnstile, Resend or R2 call in the code yet, so task 2 has nothing to wrap. The policies are ready and the first caller should use `callProvider`. "R2 retry 2" is read as two retries (three attempts); say if it should mean two attempts in total, since worst case is then 3 × 5 s plus backoff.

Verified with throwaway `node:test` tests (not committed; 4.2 owns the real ones), 9/9: jitter bounds over 10 attempts and 200 draws each; retry counts, same key on every attempt, exact delays with a fixed random; breaker transitions on a fake clock (4 failures stay closed, a success resets the count, the 5th opens, 29 999 ms still open, 30 000 ms single trial, concurrent trial rejected, failed trial re-opens and restarts the 30 s); timeouts (about 50 ms, signal aborted, parent abort, sync throw); `callProvider` (turnstile 1 call, r2 3 calls and the breaker still closed, resend 3 calls with one key, a 422 not retried).

## Phase 3.7: Resend webhook (partly blocked)

**Not live.** The persistence half of this step depends on backend work that is not in this repository: there is no database, `withTx`, `webhook_receipts`, `setEmailStatus`, audit table, Resend sender (2.7) or `docs/backend/`. Rather than invent a database layer, persistence sits behind one transactional interface, `ResendEventStore.recordOnce` in `lib/webhooks/resend-store.ts`, whose contract is spelled out there. It is unconfigured (`resendEventStore = null`), so a correctly signed delivery gets 503 and Resend retries; the route never answers 200 for an event it could not record. The first backend step that adds the database should implement it.

Built and tested: `svix` 2.11.2 (exact); `RESEND_WEBHOOK_SECRET` (optional, `whsec_` prefix, in `env.ts` and `.env.example`); `app/api/webhooks/resend/route.ts` on a testable factory in `lib/webhooks/resend.ts`. Order: secret configured (else 503) → three `svix-*` headers → 64 KB cap (413) → `verify` on the raw body (bare 401 on any failure; the library enforces the timestamp tolerance) → `applyLimit("webhook", "resend")` → parse the verified bytes → map → store. Findings worth knowing:
- **svix 2.x `verify()` returns `undefined`** (it returned the payload in 1.x). The code parses the verified raw body itself.
- **The rate limit runs after verification on purpose.** Run first, a flood of forged requests could exhaust the provider-wide 300/min and make real deliveries 429.
- **`/api/webhooks` joined `SELF_LIMITED_PATHS`**, so `proxy.ts`'s generic 30/min per-IP limiter does not throttle a burst from Resend's few addresses. Origin checks already exempted it (3.2).
- Mapped types: `email.delivered`, `email.bounced`, `email.complained`; everything else, and an authentic but unrecognised payload, gets 200 `{ignored:true}` (a retry could never succeed). Tags are accepted as an object or as `[{name,value}]`, and values must match `[A-Za-z0-9_-]{1,128}`; a hostile value becomes null. The tag names `inquiry_id` and `kind` are an assumption about 2.7.
- Logs carry only the event type, svix-id, result and whether an inquiry was matched; never the addresses, subject or tags.

Verified: 7 throwaway tests with an in-memory store that models `ON CONFLICT DO NOTHING` and payloads signed with svix's own `sign`: valid → 200 and one receipt, mapped from the tags; the same svix-id three times → one receipt, one apply; bad signature, tampered body, other secret, missing headers and a 10-minute-old timestamp → 401 with an identical body; forged flood does not touch the limiter, a verified request over the limit gets 429 with `Retry-After`; unknown types and unparseable payloads → 200 without a store call; missing secret or store → 503 with `Retry-After: 30`; store failure → 500; 70 KB body → 413. Against `next start`: bad and missing signatures 401 (also with `sec-fetch-site: cross-site`, since webhooks are origin-exempt), a validly signed delivery 503 with `Retry-After: 30`, `email.opened` 200, GET 405. **Not run:** the Resend dashboard's "send test webhook", and any real database; so "one receipt row" is shown against the fake store only.

## Phase 3.8: API response hardening

**`lib/api/respond.ts`** (shared by every route): `API_HEADERS` (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`), `apiJson`, `apiNoContent`, the size constants (`PUBLIC_JSON_MAX_BYTES` 16 KB, `ADMIN_JSON_MAX_BYTES` 256 KB, the latter unused until admin routes exist) and `unsupportedMethods([...])`. `jsonError` now also sets nosniff.

**Audit of the five routes** (`inquiries`, `rum`, `collect`, `csp-report`, `webhooks/resend`):
- **Next's built-in 405 has no `Allow` header** (RFC 9110 requires one), and its automatic OPTIONS answer lists only what is exported. Each route now exports `export const { GET, PUT, PATCH, DELETE, HEAD, OPTIONS } = unsupportedMethods(["POST"])`, so a wrong method gets 405 with `Allow: POST, OPTIONS` and OPTIONS answers 204 with the same. This departs from "export only implemented methods", which cannot produce an `Allow` header.
- All success and failure responses go through the shared helpers; the per-route `NO_STORE` constants and hand-built `Response.json` error bodies are gone (`rum`, `collect` and the webhook now use `jsonError` / `apiJson`).
- **`/api/inquiries` bug found by the smoke test and fixed:** the 3.1 stub turned every body error into 400, so oversize and wrong content type could not be 413 and 415; and once that was fixed, the rethrown `HttpError` fell into the unknown-error branch and became a 500 plus a false error report. `HttpError` is now an expected refusal (logged as a code only). Schema failure and bad JSON stay 400.
- **`/api/csp-report` behaviour change:** it had its own copy of the body reader and logged non-JSON bodies as raw text. It now uses `parseJson` (415 wrong type, 413 over 8 KB, 400 not JSON, as `{error}` bodies, which browsers ignore) and only logs a well-formed report. This closes a path that let anyone write 8 KB of arbitrary text to the log at the sample rate.
- **Body limits, explicit per route:** inquiries 16 KB, collect 16 KB, rum 8 KB, csp-report 8 KB, **webhook 64 KB** (a signature-checked provider endpoint; a limit below a legitimate Resend payload would make deliveries fail and retry forever, so this is the one that does not follow the 16 KB public rule). Admin 256 KB is defined, not yet used.
- Order on the webhook means an unsigned malformed body is **401** (authenticity before content) and an oversized one is 413, so the smoke test expects those, not 400.
- With analytics off, `/api/rum` and `/api/collect` answer 204 to everything before reading the body (by design, 3.x notes); the script has an `--analytics` mode for the validating behaviour.

**`scripts/api-smoke.ts`** (`npx tsx scripts/api-smoke.ts [--analytics]`, `BASE_URL`): per route, GET/PUT/PATCH/DELETE → 405 with `Allow`, OPTIONS → 204, malformed JSON, a body 1 KB over the limit, and a wrong content type; on **every** response it also asserts `nosniff`, `no-store`, `x-request-id`, a JSON content type, and that the body contains none of `at `, `Error:`, `postgres`, `neon`, `select `. Each request has a random `x-real-ip`, so the per-IP limits never decide the result and re-runs do not 429. `scripts/**` joined the `process.env` allowlist.

Verified on a production build with Redis (a real `redis-server` behind the REST adapter used in 3.1): **424 checks pass with analytics off and 430 with `--analytics`, zero `server_error` log lines**; a negative control (no webhook secret) fails the two webhook assertions with exit 1. Gate 3: `tsc`, lint and build clean; no `console.` in server code and no `sql.raw` / `new Function`; `/` carries the report-only CSP and `x-request-id`; Playwright 44/44. Checklist items re-checked: intake with Redis unreachable answers **503 with `Retry-After: 30`**, and the sixth intake request gets **429 with `Retry-After`**.

**Checklist items not done** (the things they refer to do not exist yet): CSP console check on the contact *form* and the admin pages (neither exists; the public pages were checked in 3.3); "webhook configured in Resend, test deliveries update the lead's email status" (the event store is unwired, see 3.7, so a delivery gets 503); "logs show redacted PII" was verified in 3.4, not re-run here.
