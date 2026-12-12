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
