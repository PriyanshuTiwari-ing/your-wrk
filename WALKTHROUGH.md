# WALKTHROUGH

What was built, what was verified, and what is still yours to fill in.

## Verified (production build, Playwright + Chromium)

| Check | Result |
|---|---|
| `npx tsc --noEmit` · `npm run lint` · `npm run build` | Pass, no warnings |
| 320 / 375 / 768 / 1024 / 1440px × light / dark (10 combinations) | 0 console errors, 0 hydration warnings, 0 failed requests |
| Horizontal overflow (`scrollWidth ≤ innerWidth`) | None at any width, including 320 and 375 |
| Computed fonts on `h1`, `p`, `.tabular-meta` | Plus Jakarta Sans, Inter, JetBrains Mono (all three loaded, no fallback) |
| Click project 01 → drawer | Opens via intercepted route, URL `/work/editorial-storefront`, focus moves into the dialog, page behind is `inert` |
| Drawer scroll | Drawer scrolls (600px) while the page stays at its position; wheel over the scrim doesn't move the page |
| `Escape` | URL returns to `/`, scroll position restored, focus returns to the project row |
| "Next project" inside the drawer | Swaps in place (`replace`), close still returns to `/` |
| Hard reload of `/work/[slug]` | 200, standalone SSR page, no dialog, no 404. Unknown slug returns 404 with the editorial 404 page |
| Theme toggle | Dark class and `rgb(10, 10, 11)` background applied immediately (no transition) |
| Copy email | Label swaps to "Copied ✓" next to the button, clipboard holds the address, reverts after 2s |
| Anchor nav (Lenis) | "Capabilities" glides to the section and lands just under the header |
| `prefers-reduced-motion: reduce` | Lenis is not mounted, hero is fully visible |
| Local production metrics (headless, unthrottled) | LCP 116ms · CLS 0 · JS 647KB raw · CSS 33KB · fonts 113KB |
| Grep: buzzwords, raw hex utilities, `space-x/y`, `ease-in`, gradients, emoji, `framer-motion`, `tailwind.config` | None found |

Screenshots (all 5 widths × both themes, plus drawer, hover preview, standalone and 404) were reviewed during the session but are not committed.

## Not verified
- **Real touch devices and Safari/Firefox.** Only Chromium was run. The magnetic CTA, `syncTouch: false` behaviour and iOS input zoom are implemented to spec but untested on hardware.
- **Reduced-motion drawer.** The opacity-only variant is implemented, but I only checked Lenis and the hero under reduced motion, not the drawer fade itself.
- **Throttled-network Core Web Vitals.** The numbers above are from a local, unthrottled run. Run Lighthouse against the deployed site.
- **APCA/WCAG contrast** is taken from the values in `DESIGN.md`; I did not re-measure rendered pixels.

## Decisions worth knowing
- `cacheComponents` / `partialPrefetching` (enabled by the `create-next-app` default) are **off**. Everything is statically generated already, and Cache Components' route-preserving behaviour adds risk to the intercepted drawer for no gain.
- Tailwind uses `@tailwindcss/postcss`, not the `@tailwindcss/turbopack` loader the scaffold added.
- Design/QA skills named in the brief (`frontend-design`, Emil Kowalski's, Vercel `web-design-guidelines`, Addy Osmani `accessibility`) were not installable in this session. Their rules are encoded as checklists in `.claude/skills/studio-portfolio-craft/SKILL.md` and were applied by hand. `impeccable` ran for real.
- **impeccable findings kept on purpose** because the brief specifies them: Inter / Plus Jakarta Sans as fonts, the `#F5F4EF` cream canvas, and the numbered mono section labels. Hero measure stays at the specified `60ch` (impeccable measures ~88 characters per line).
- The hover preview lives in the sticky left rail, not under the cursor, and only on hover-capable desktop widths; every other device gets an inline 16:10 frame per row.

## Still yours to fill in (all in `data/portfolio.ts`, marked `[SLOT]`)
1. **All three projects are samples.** Title, client, copy, metrics, tags. Set `sample: false` and add `links` / a `cover` image (`/public/work/<slug>/`, 16:10) to remove the "Sample" tag, the drawer note, and to include the project in JSON-LD.
2. `contact.email` (`hello@savriol.com` placeholder), `calUrl`, `github`, `linkedin`, `whatsapp`. Empty ones are hidden; the booking button falls back to email.
3. `contact.replySla` ("within one business day, IST") — confirm it's true.
4. `site.url` (`https://savriol.com`) — used for `metadataBase`, canonical URLs and JSON-LD. Set the real production domain.
5. Weekly stack lists in `capabilities` — confirm they're accurate.
6. `milestones` (needs 2+ entries to show the Journey section) and `personalDetail`.
7. `quotes` — the Proof section stays omitted until a verified quote is added (the section component still needs to be built when you have one).
8. Optional: an Open Graph image (`app/opengraph-image.*`).
9. **Contact form delivery (environment, not `data/portfolio.ts`).** Set `RESEND_API_KEY`, `CONTACT_FROM_EMAIL` (a sender on a domain verified in Resend) and `CONTACT_TO_EMAIL` together; see `.env.example`. Until then `/api/contact` answers 503 and the form shows "Email hello@savriol.com instead." Rate limiting for it also needs the Upstash variables. The send path was tested against a stubbed `fetch`, not against Resend itself.
