# DESIGN.md — Visual authority

The binding design system for this repository. When a skill, template or library default disagrees with this file, this file wins.

## 1. Colour tokens

Defined once in `app/globals.css` as CSS variables (`:root` = light, `.dark` = dark). They are exposed to Tailwind v4 via `@theme inline` and never written as raw hex in components.

| Token | Tailwind name | Light (default) | Dark |
|---|---|---|---|
| `--surface-bg` | `canvas` | `#F5F4EF` Warm Alabaster | `#0A0A0B` Matte Obsidian |
| `--surface-subtle` | `subtle` | `#ECEAE3` Honed Stone | `#121214` Matte Basalt |
| `--surface-elevated` | `elevated` | `#FFFFFF` Crisp Sheet | `#1A1A1D` Elevated Slate |
| `--line-hairline` | `hairline` | `#D8D5CC` Warm Mortar | `#27272B` Obsidian Rule |
| `--line-strong` | `strong` | `#B8B4A8` Pressed Mortar | `#3A3A40` Honed Slate |
| `--ink-primary` | `ink` | `#141413` Carbon Ink | `#F2F1EC` Warm Bone |
| `--ink-muted` | `muted` | `#595751` Warm Graphite | `#B6B4AC` Warm Ash |
| `--brand-accent` | `accent` | `#B53D24` Architectural Vermilion | `#E57A52` Burnished Terracotta |
| `--brand-accent-hover` | `accent-hover` | `#962F1A` Deep Terracotta | `#EE8D68` Warm Copper |
| `--brand-accent-ink` | `accent-ink` | `#FAF9F5` Warm Chalk | `#0A0A0B` Matte Obsidian |
| `--signal-ok` | `ok` | `#1F6F4A` Forest Signal | `#58C48B` Refined Sage |

Rules
- Depth comes from three solid planes (canvas → subtle → elevated) plus 1px hairlines. No gradients, glows, orbs, glass cards or grey drop-shadow halos.
- Alpha is allowed in exactly three places: sticky header (`bg-canvas/90 backdrop-blur-md`), drawer scrim, drawer elevation shadow.
- Dark accent `#E57A52` is used only at ≥14px weight 500–600: buttons, active underlines, focus rings, icons. Never for small regular body text.
- `--signal-ok` is used only for the availability dot and its label.
- Theme switch: `next-themes`, `attribute="class"`, `disableTransitionOnChange`, default `light`.

## 2. Borders and radius

- Draw each border once: rows use `border-t`, and only the list's last row adds `border-b`. Internal dividers stay inside outer boundaries.
- `--radius-control: 4px` (buttons, inputs, tags) · `--radius-panel: 8px` (media frames) · `--radius-sheet: 12px` (drawer's left edge only; the right edge is flush with the viewport). No `rounded-2xl`/`3xl`.

## 3. Typography

Loaded via `next/font/google` (`subsets: ["latin"]`, `display: "swap"`), so there are no runtime font requests.
`--font-jakarta` → `--font-display`, `--font-inter` → `--font-sans`, `--font-jetbrains` → `--font-mono`.

| Utility | Face | Size (375 → 1440px) | LH | Tracking | Weight |
|---|---|---|---|---|---|
| `text-display` | Plus Jakarta Sans | `clamp(2.500rem, 1.708rem + 3.380vw, 4.750rem)` 40→76px | 1.02 | -0.035em | 600 |
| `text-h2` | Plus Jakarta Sans | `clamp(1.750rem, 1.310rem + 1.878vw, 3.000rem)` 28→48px | 1.10 | -0.025em | 600 |
| `text-h3` | Plus Jakarta Sans | `clamp(1.250rem, 1.074rem + 0.751vw, 1.750rem)` 20→28px | 1.22 | -0.02em | 500 |
| `text-lead` | Inter | `clamp(1.125rem, 1.037rem + 0.376vw, 1.375rem)` 18→22px | 1.50 | -0.01em | 400 |
| `text-body` | Inter | `clamp(1.000rem, 0.978rem + 0.094vw, 1.062rem)` 16→17px | 1.62 | -0.005em | 400 |
| `text-ui` | Inter | `clamp(0.812rem, 0.790rem + 0.094vw, 0.875rem)` 13→14px | 1.40 | 0 | 500 |
| `text-meta` | JetBrains Mono | `clamp(0.719rem, 0.697rem + 0.094vw, 0.781rem)` 11.5→12.5px | 1.40 | 0.04em | 400 |

- `@utility tabular-meta`: `font-variant-numeric: tabular-nums; font-variant-ligatures: no-contextual;`. Apply it to every mono element.
- Measures: display 14–18ch · lead 58ch · body 65ch. Display and H2 use `text-wrap: balance`, sentence case and left alignment.
- No weight below 400. No weight change on hover/focus/active (change colour only). `::selection` uses accent / accent-ink. Inputs are ≥16px.
- Headlines get no italic or colour-highlighted single words. No giant all-caps eyebrows; section labels use the mono index form `01 / Selected work`.

## 4. Grid

- Container: `mx-auto w-full max-w-[84rem] px-5 sm:px-8 lg:px-12`.
- Grid: `grid grid-cols-1 lg:grid-cols-12 gap-6`.
- Header `3 / 6 / 3`, `min-h-16`, sticky, `border-b border-hairline`.
- Hero: H1 `lg:col-span-10`, then a `4 / 8` row, then a hairline focus strip.
- Every body section: `py-20 lg:py-32`, a single `border-t border-hairline`, a `4 / 8` split. The left rail is sticky (`lg:sticky lg:top-24 lg:self-start`) and holds the index, the H2 and one anchor sentence.
- One layout primitive repeated across the site: the asymmetric 4/8 split plus hairline-divided index rows. No 3-card icon grids, nested cards or coloured card edges.

## 5. Motion

- `motion/react` with `LazyMotion(domAnimation, strict)` + `m.*`, and `MotionConfig reducedMotion="user"`.
- `EDITORIAL_EASE = [0.22, 1, 0.36, 1]`. CSS equivalent `cubic-bezier(0.22, 1, 0.36, 1)`. No `ease-in`, no overshoot.
- Animate only `transform`, `opacity`, `clip-path`.

| Moment | Spec |
|---|---|
| Hero mount | CSS keyframes from first paint (no JS): 0.58s, y 16→0, stagger 0.06. The heading and positioning paragraph (LCP candidates) only rise and are never transparent; the focus strip also fades 0→1. Reduced motion: strip fades 180ms, the rest static |
| Section entrance | `whileInView`, once, amount 0.15, 0.52s, y 14→0, per group (not per sentence) |
| Drawer | enter 460ms x 100%→0 · exit 300ms · scrim 200ms opacity |
| Hover | 160ms, behind `@media (hover: hover)`; row arrow translates (2px, −2px) |
| Press | `scale(0.97)` over 120ms |
| Pop-ins | from `scale(0.96)` + opacity 0, never `scale(0)` |
| Magnetic CTA | only for `(hover: hover) and (pointer: fine)` without reduced motion; ≤6px; spring 260/24/0.4 |
| Instant (0ms) | Escape, focus moves, theme switch, hover resets |

- Lenis: `autoRaf: false`, `lerp: 0.085`, `smoothWheel: true`, `syncTouch: false`, driven from Motion's `frame.setup(update, true)` and cancelled with `cancelFrame`. Not mounted under `prefers-reduced-motion: reduce`. Scrollable drawers carry `data-lenis-prevent`.

## 6. Interface details

- Use semantic `<button type="button">` / `<a>` / `<Link>`. Interactive controls get `select-none`, decorative layers get `pointer-events-none`.
- Row padding sits inside the link, so there are no dead zones. Mobile hit targets are ≥44×44px.
- Focus ring: `box-shadow: 0 0 0 2px var(--surface-bg), 0 0 0 4px var(--brand-accent)`.
- Icon-only buttons have an `aria-label`. Icons: `lucide-react`, 1.5px stroke, used sparingly. No emoji.
- Copy feedback is shown inline next to its trigger (“Copied ✓”, 2s). No toasts.
- The desktop nav (≥768px) shows Work · Capabilities · About · Contact. No desktop hamburger.
- Targets: LCP < 2.5s · INP ≤ 200ms · CLS < 0.1.
