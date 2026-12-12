# Implementation plan

Status: **implemented**. See WALKTHROUGH.md for verification results and remaining content slots.

## 1. Versions (checked on npm, 2026-12-12)
Next 16.5.1 · React 19.3.1 · Tailwind CSS 4.3.5 (`@tailwindcss/postcss`) · motion 15.0.2 · lenis 1.3.30 · next-themes 0.4.6 · lucide-react · clsx · tailwind-merge · impeccable 4.13.11 (for `detect`).
TypeScript: whatever `create-next-app@16.5.1` installs. If it pulls TS 7 and the Next build rejects it, pin `typescript@^5` and record the change here.

## 2. Routes
| Route | Kind | Notes |
|---|---|---|
| `/` | SSG, Server Component | Sections + JSON-LD (`Person`, `ProfessionalService`; `CreativeWork` only for non-sample projects) |
| `/work/[slug]` | SSG (`generateStaticParams`) | Standalone case study, `generateMetadata` with OpenGraph, awaits `params` Promise |
| `@drawer/(.)work/[slug]` | Intercepting route | Opened by soft navigation from the index (`<Link scroll={false}>`); right-side drawer `max-w-[780px]` |
| `@drawer/default.tsx` | Returns `null` | Prevents 404 on hard reload |
| `not-found.tsx` | Server | Editorial 404; the slug page calls `notFound()` for unknown slugs |

## 3. Server/client boundary
- **Server:** `layout`, `page`, all section components, `Header` shell, `CaseStudyContent`, `ProjectVisual` (SVG mockups).
- **Client (leaf islands):** `ThemeProvider`, `MotionProvider`, `SmoothScroll`, `HeaderClock`, `ThemeToggle`, `MagneticButton`, `WorkIndex` (hover preview state), `CaseStudyDrawer` (dialog shell, focus trap, Escape → `router.back()`), `CopyEmailButton`, `ScrollToTopButton`, `Reveal`, `MobileNav`.
- `CaseStudyContent` is rendered on the server and passed as children into the client `CaseStudyDrawer`, so the drawer and the standalone page share one component.

## 4. Tokens and CSS (`app/globals.css`)
`@import "tailwindcss"` and `"lenis/dist/lenis.css"` → `@custom-variant dark (&:where(.dark, .dark *))` → `:root`/`.dark` variables from `DESIGN.md` → `@theme inline` mapping (`--color-canvas`, `--color-ink`, `--color-muted`, `--color-accent`…, `--font-display/sans/mono`, `--radius-control/panel/sheet`) → `@utility` for `text-display…text-meta`, `tabular-meta`, `focus-ring` → `@layer base` resets (smoothing, selection, focus-visible, reduced motion).

## 5. Decisions to note
1. **Hover preview placement:** on desktop the 16:10 preview appears in the sticky left rail under the section anchor, not following the cursor. That means no pointer tracking, no jitter and no overlap with text. On mobile each row shows its frame inline.
2. **Media:** there are no real screenshots yet, so each project gets a bespoke inline SVG drawn with theme tokens: an editorial grid wireframe (01), a system architecture diagram (02) and a triage pipeline (03). They use fixed 16:10 frames, so zero CLS. Real images go into `/public/work/<slug>/` later through a `cover` field.
3. **Placeholder integrity:** each project has `sample: true`, which renders a mono `Sample` tag on the row and a one-line note in the case study, and is excluded from JSON-LD. Flipping it to `false` once real data is in removes all three.
4. **Missing links:** while `calUrl` is empty, “Book a scoping call” uses `mailto:`. Empty GitHub/LinkedIn/Cal entries are hidden, not shown as dead links.
5. **Journey section** stays hidden until there are 2 or more milestones. **Proof section** is omitted. Section indices are computed, so numbering stays continuous.
6. **Reduced motion:** Lenis isn't mounted at all (I won't rely on library defaults). `MotionConfig reducedMotion="user"` turns slides into opacity fades; magnetic is off.
7. **Skills:** this session's GitHub access is scoped to `your-wrk` only, so I won't pull `frontend-design`, the Emil Kowalski skills, Vercel `web-design-guidelines` or Addy Osmani `accessibility` from their repos. Their rules are written as checklists in `studio-portfolio-craft/SKILL.md` and applied in Phase 4. `impeccable` is on npm, so `npx impeccable detect` will run for real. (Since there's no `src/`, it runs on `app components data lib`.)

## 6. Build order
1. Scaffold with `create-next-app` (TS, ESLint, App Router, no `src/`, Tailwind v4) and install deps.
2. `globals.css`, `icon.svg`, `layout.tsx`, `lib/*`, providers, `data/portfolio.ts`.
3. Header → Hero → WorkIndex + drawer routes + CaseStudyContent → About → Capabilities → Journey (conditional) → Contact + footer → 404 → JSON-LD.
4. Phase 4 audits (grep, impeccable, motion/a11y/interface checklists).
5. Phase 5: `tsc`, `lint`, `build`. Then Playwright on the production server at 320/375/768/1024/1440 × light/dark: console, hydration, 404s, overflow, computed fonts, drawer routing + Escape, hard reload, theme flash, copy button, reduced motion. Screenshots in the scratchpad, summarised in `WALKTHROUGH.md`.
