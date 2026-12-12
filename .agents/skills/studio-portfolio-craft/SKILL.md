---
name: studio-portfolio-craft
description: Design, copy and QA rules for the Priyanshu Tiwari / Savriol portfolio. Use before writing or reviewing any UI, CSS, motion or copy in this repository, and before declaring any change done.
---

# Studio portfolio craft

Authority order: `DESIGN.md` (tokens, type, grid, motion) → `CONTENT_BRIEF.md` (every word) → this skill (bans + QA). Read the first two before editing UI or copy.

## Hard bans (P0, fix before anything else)
1. Purple/indigo/cyan gradients, `bg-gradient-*`, glowing or blurred orbs, frosted glass cards, grey drop-shadow halos.
2. A centered hero, a hero H1 set in Inter, or a pill badge floating above the H1.
3. A single italic or accent-coloured word inside a headline.
4. 3-column icon-topped feature cards, coloured top/left card borders, cards inside cards.
5. Low-contrast muted grey (APCA Lc < 60 for body), giant all-caps tracked eyebrows.
6. Skill percentages, progress bars, star ratings, logo/tool walls.
7. Overshoot curves (`[0.34, 1.56, 0.64, 1]`), `scale(0)` pop-ins, CSS `ease-in`, animating every paragraph.
8. Emoji in UI, stock photos, AI blob imagery.
9. These words, anywhere in copy or metadata: passionate, innovative, cutting-edge, elevate, seamless, digital realm, synergy, disrupt, holistic, transformative, unlock, leverage, next-level, world-class, pixel-perfect, crafting digital magic, solutions-driven, delve, embark.
10. Unverified vanity stats, “Coming soon” dead sections, lorem ipsum, fake testimonials. Sample projects must show their `Sample` tag.
11. `tailwind.config.*`, `space-x-*`/`space-y-*`, raw hex utilities (`bg-[#…]`, `text-[#…]`), unstyled shadcn defaults.
12. A desktop hamburger menu. Work · Capabilities · About · Contact stay visible at ≥768px.

## Motion review (Emil Kowalski–style checklist)
- Every curve is `[0.22, 1, 0.36, 1]` / `cubic-bezier(0.22, 1, 0.36, 1)`. UI transitions are ≤200–300ms; the drawer enters in 460ms and exits in 300ms.
- Only transform/opacity/clip-path are animated. Press is `scale(0.97)`. Pop-ins start from `scale(0.96)`.
- Hover effects are gated by `(hover: hover)`. The magnetic effect is gated by pointer: fine and no reduced motion.
- Lenis is driven by `frame.setup(fn, true)` + `cancelFrame`, and isn't mounted under reduced motion. Scrollable overlays have `data-lenis-prevent`.
- Anything that happens often (Escape, focus, theme, hover reset) is instant.

## Interface review (Vercel web-design-guidelines / Rauno-style checklist)
- Semantic button/link elements. Every icon-only control has an `aria-label`. Focus is visible via the box-shadow ring.
- Hit targets ≥44px on mobile. No dead zones between rows. `select-none` on controls.
- No `font-weight` change on state. `tabular-meta` on all mono and number text. Inputs ≥16px.
- Each border is drawn once. Solid tokens only (alpha only for the header, scrim and drawer shadow).
- Off-screen loops pause. Video is `muted playsInline`. No layout shift from fonts or media (fixed aspect ratios).

## Accessibility review (Addy Osmani–style checklist)
- Landmarks: one `header`, `main`, `footer`; one `h1` per page; heading levels in order.
- The drawer is `role="dialog"` with `aria-modal` and `aria-labelledby`, traps focus, restores focus on close, and closes on Escape.
- Skip link to `#main`. Contrast of text tokens has been verified (see `DESIGN.md`); don't introduce new colours.
- Reduced motion: slides become opacity fades and nothing moves positionally.

## Deterministic checks (run before calling work done)
```bash
grep -rniE "passionate|innovative|cutting-edge|elevate|seamless|digital realm|synergy|disrupt|holistic|transformative|unlock|leverage|next-level|world-class|pixel-perfect|delve|embark" app components data lib
grep -rnE "bg-\[#|text-\[#|border-\[#|space-[xy]-|ease-in[^-]|framer-motion|@studio-freight" app components lib
npx impeccable detect app components
npx tsc --noEmit && npm run lint && npm run build
```
Then check the site in a browser at 320/375/768/1024/1440px in both themes: no console errors or hydration warnings, no 404s, `scrollWidth <= innerWidth`, the expected fonts actually loaded, the drawer opens/scrolls/closes via Escape, and a hard reload of `/work/[slug]` renders the standalone page.
