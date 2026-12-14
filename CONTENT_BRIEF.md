# CONTENT_BRIEF.md — Locked copy

The single source for every word on the site. `data/portfolio.ts` is generated from this file.
`[SLOT]` = a placeholder awaiting real content. Every slot is typed in `data/portfolio.ts` and listed in `WALKTHROUGH.md`.

Voice: first person, plain verbs, concrete nouns. No buzzwords (the ban list is in `.claude/skills/studio-portfolio-craft/SKILL.md`).

---

## Meta
- Title: `Priyanshu Tiwari — Design engineer, Delhi NCR`
- Description: `Web interfaces, full-stack systems and practical AI automation. Founder of Savriol, a small senior web studio launching soon.`
- Wordmark: `Priyanshu Tiwari`
- Nav: `Work` · `Capabilities` · `About` · `Contact`
- Header clock: `Delhi NCR` + live `HH:MM IST`

## 01 · Hero
- **H1:** `Fast, clear web products you can own.`
  - Alternatives: `Web products that load fast and stay maintainable.` / `Interfaces, systems and AI, built to last.`
- **Availability:** `Taking select projects` (green dot)
- **Meta:** `Delhi NCR, India · IST (UTC+5:30)` / `Design engineer · Founder, Savriol`
- **Positioning:** `I design and build web interfaces, full-stack systems and practical AI automation for teams that need a fast site and a codebase they can run without me. Savriol, launching soon, brings the same standard with a small senior team.`
- **CTAs:** `Book a scoping call →` (Cal.com `[SLOT]`; falls back to `mailto:` while empty) · `Read selected work ↓`
- **Focus strip:** `01 Interfaces & motion` · `02 Full-stack systems` · `03 AI automation` · `04 Design systems & brand`

## 02 · Selected work (`#work`)
- Rail: `01 / Selected work` · H2 `Selected work` · `Three builds, each tied to one bottleneck and one measurable result.`
- All three projects are `[SLOT]` samples. They render with a visible mono `Sample` tag and a drawer note, and are excluded from JSON-LD until they're replaced.

### 01 · Editorial storefront rebuild — Frontend & Motion · 2026 `[SLOT]`
- Row outcome: `Template theme replaced with a static-first storefront; product pages load in under a second.`
- Client / role: `Independent apparel label` · `Design and front-end engineering`
- **Context & bottleneck:** `The brand ran on a theme with 14 third-party scripts. Product pages took over four seconds to show the first image on mid-range Android phones, and every layout change needed a theme developer.`
- **Architecture & execution:** `Rebuilt the storefront on Next.js with static product pages revalidated by inventory webhooks. Motion runs on transform and opacity from one shared scroll loop. Trade-off: two rarely used marketing widgets were dropped to keep the main thread clear.`
- **Outcome:** `Largest Contentful Paint fell from 4.2s to 1.1s on a throttled mid-range profile. The team now edits collections in the CMS without a developer.`
- Deltas: `LCP 4.2s → 1.1s` · `Third-party scripts 14 → 3`
- Tags: `Next.js` `TypeScript` `Tailwind CSS` `Motion` `Headless CMS`

### 02 · Operations dashboard and API — Full-Stack & Systems · 2026 `[SLOT]`
- Row outcome: `Four shared spreadsheets moved into one typed dashboard with role-based access.`
- Client / role: `Regional logistics operator` · `Full-stack engineering`
- **Context & bottleneck:** `A logistics team tracked 600 weekly shipments across four shared spreadsheets. Edits collided, and nobody could tell which row was current.`
- **Architecture & execution:** `Postgres schema with row-level security, a typed API layer, and a server-rendered dashboard with optimistic updates. Trade-off: one Postgres database instead of a separate queue service, to keep hosting to one bill and one failure point.`
- **Outcome:** `Weekly reconciliation went from about six hours to under one. Every change now has an author and a timestamp.`
- Deltas: `Reconciliation 6h → <1h` · `Sources of truth 4 → 1`
- Tags: `Next.js` `Postgres` `Supabase` `Drizzle ORM` `Zod`

### 03 · Support inbox triage agent — AI & Automation · 2026 `[SLOT]`
- Row outcome: `Incoming tickets classified, routed and drafted before a person opens them.`
- Client / role: `B2B software support team` · `AI engineering`
- **Context & bottleneck:** `A five-person support team spent the first hour of each day sorting more than 200 overnight emails by hand.`
- **Architecture & execution:** `An LLM classifier with structured output routes each ticket and drafts a reply grounded in the help center. Low-confidence tickets go straight to a person. Trade-off: nothing sends automatically; every draft is reviewed, which keeps accuracy visible and mistakes cheap.`
- **Outcome:** `First response time dropped from five hours to 40 minutes. Seven in ten drafts go out with light edits.`
- Deltas: `First response 5h → 40m` · `Drafts sent with light edits 70%`
- Tags: `Vercel AI SDK` `TypeScript` `Postgres` `pgvector` `Inngest`

## 03 · About (`#about`)
- Rail: `02 / Philosophy` · H2 `Built like software, not a brochure.` · `How I work now, and how Savriol will work.`
- P1: `I'm Priyanshu, a design engineer based in Delhi NCR. I work across the whole build: interface, data layer, deployment, and the automation that keeps it running. One person accountable from the first sketch to the last deploy.`
- P2: `Most slow, hard-to-change sites aren't a talent problem. They come from templates nobody questioned and from handoffs where context gets lost between the designer, the developer and whoever inherits the code. I'd rather make fewer things and make them properly.`
- P3: `Savriol is the studio I'm building around that idea, and it launches soon. When a project needs more hands, I bring in senior people I've vetted and worked beside. No junior handoffs: you keep talking to the person writing the code.`
- Principles:
  - `01 / Speed is a design material.` — `Load time and input delay shape how a product feels as much as type and colour do. I set budgets before the first component and check them on real devices.`
  - `02 / Real content drives layout.` — `Layouts start from the actual words, data and images. If content is going to change the design, it should change it early.`
  - `03 / Code you can own after launch.` — `Typed, documented and built on standard tools, so your team or the next developer can keep shipping without calling me.`

## 04 · Capabilities (`#capabilities`)
- Rail: `03 / Capabilities` · H2 `What I build, and with what.` · `Four areas, each with what you receive and the tools I use every week.`
- Stack lists are `[SLOT]`: confirm the weekly tools.

| Domain | Deliverables | Weekly stack |
|---|---|---|
| 01 / Frontend & Motion | Marketing sites and product interfaces · Motion systems on transform and opacity · Accessible components to WCAG 2.1 AA | Next.js, React, TypeScript, Tailwind CSS, Motion, Lenis |
| 02 / Full-Stack & Systems | Data models and typed APIs · Auth, roles and admin tools · Deployment, caching and monitoring | Node.js, Postgres, Supabase, Drizzle ORM, Vercel |
| 03 / AI & Automation | LLM features with structured output · Inbox and document workflows · Evaluation sets before launch | Vercel AI SDK, Claude and OpenAI APIs, pgvector, Inngest |
| 04 / Design & Brand | Interface design in Figma · Design tokens and type systems · Identity for early-stage products | Figma, variable fonts, SVG |

## 05 · Journey — hidden for now
- Renders only when `milestones` has at least two entries. One seeded entry: `2026 · Savriol · Founder · Studio for web interfaces, systems and AI automation · Accepting first select projects.`
- Further milestones and the personal detail are `[SLOT]`.

## 06 · Proof — omitted
- No verified quotes yet. The section is not rendered and there are no fake testimonials.

## 07 · Contact (`#contact`)
- Rail: `04 / Contact` (indices renumber automatically while Journey is hidden) · H2 `Start with a 30-minute call.` · `Solo sprints now, Savriol engagements from launch.`
- Body: `Tell me what's slow, broken or missing. I'll tell you whether I'm the right fit, what I'd build first, and roughly what it costs. If I'm not the right fit, I'll say so and point you to someone who is.`
- SLA `[SLOT]`: `I reply within one business day, IST.`
- CTA `Book a scoping call →` · copy button `hello@savriol.com` `[SLOT]` → `Copied ✓`
- Channels: `Email` · `GitHub [SLOT]` · `LinkedIn [SLOT]` · `Cal.com [SLOT]` (each is hidden while its URL is empty)
- Form (below the CTA row, above the channels): lead-in `Or send the details now.` · fields `Name` · `Email` · `Subject (optional)` · `Message` · button `Send message →` (while sending `Sending…`)
- Form success: `Message sent.` · `I reply within one business day, IST.` (reuses the SLA line)
- Form errors: `Couldn't send that. Email hello@savriol.com instead.` (server or network failure, address from the Email channel) · `Something looked off. Wait a moment and try again.` (rejected input or sent too fast) · `Too many messages. Try again in a few minutes.` (rate limit)

## Emails (sent from the inquiry outbox)
- Visitor confirmation: subject `Got your message` · heading `Thanks, {first name}.` · `Your message reached me.` + the SLA line (`I reply within one business day, IST.`) · `I'll read it in full and reply from this address. If it is urgent, email {Email channel address}.` · label `What you sent` before the quoted message (first 300 characters, `…` after) · sign-off `Priyanshu Tiwari · Savriol`
- Founder notification: subject `New inquiry: {name}` · label rows `Name` · `Email` · `Company` · `Subject` · `Project type` · `Budget` · `Timeline` · `Message` · link `Open in admin →`

## Footer
- Left: `© 2026 Priyanshu Tiwari · Savriol` / `Set in Plus Jakarta Sans, Inter and JetBrains Mono. Built with Next.js.`
- Right: `Delhi NCR` + live time · `Back to top ↑`

## 404
- `404 / Not found` · H1 `This page isn't here.` · `The link may be old, or the case study may have moved.` · `Back to the index →`
