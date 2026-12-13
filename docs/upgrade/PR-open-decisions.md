# Open decisions (for the PR description)

None of these is decided in code. Each needs an owner's answer before the PR merges or the site goes live.

## 1. CSP: static SRI vs `'unsafe-inline'`
Report-only today; enforcing it would break the site (71 distinct inline-script hashes across 5 routes, 56 of them on a single route). Data, options and a recommendation are in [`ADR-csp.md`](ADR-csp.md). The 4.6 CSP test is parked until this is decided.

## 2. `ANALYTICS_ENABLED=1` only after the legal review
The default is `0`, and `env.ts` rejects `1` without `SITE_HOST` and the Upstash variables. With the flag off: the collector and RUM endpoints return 204 and do nothing, the client reporter is not rendered, and the web-vitals code is never downloaded. Do not set it in any environment until the EU legal review has confirmed the ePrivacy Art. 5(3) position (EDPB Guidelines 2/2023). For that review: the design stores no IP, user agent, query string or full referrer; the daily salt lives at most 48 h; counters expire after 400 days; Sec-GPC is honoured. The theme toggle's `localStorage` write (user-initiated) is the one browser-storage use and should be on the review's list. All telemetry testing so far used a mock Redis, never real Upstash.

## 3. AI crawler policy in `robots.ts`
Thirteen AI crawlers are named explicitly and currently **allowed** (everything except `/api/`). This is the default, marked `// DECISION` in `app/robots.ts`. Allow or opt out per crawler (training vs search vs user-triggered fetch) is a business decision. `robots.txt` is a request, not access control.

## 4. Outbox cron frequency (Vercel plan)
`vercel.json` runs `/api/cron/outbox` once a day (`0 6 * * *`), the only schedule the Hobby plan accepts (a sub-daily cron fails the deploy there). That is enough because the primary path is `after()` in `POST /api/inquiries`, which sends the emails within seconds of the response; the cron only retries events that run could not finish and reclaims events a crashed run left in `processing`. On Vercel Pro, change the schedule to `*/5 * * * *` so retries (backoff 2, 4, 8 ... 60 minutes) are picked up promptly.

## Also open (not in the list above)
- `site.url` is still the placeholder `https://savriol.com`; canonicals, the sitemap and JSON-LD use it.
- All three projects are `sample: true`, so no project page emits `CreativeWork` JSON-LD.

## 5. New case studies created in the CMS cannot get a page yet (sub-step 2.15)
Two things still use the bundled project list, so the CMS can edit and publish the three seeded case studies but cannot add a fourth page:
- **`next.config.ts`** builds its rewrite of unknown `/work/<slug>` URLs to a 404 from `data/portfolio.ts`. A slug created in the CMS is not on that list, so its URL answers 404. The rewrite exists because a `notFound()` inside a prerendered page would answer 200. Options: keep the rewrite and regenerate it at build time from the database (a new case study then needs a redeploy), or drop the rewrite and accept a soft 404 for unknown slugs.
- **`components/CaseStudyContent.tsx`** (frozen) takes the case study as a prop but looks up the "next project" link and the "01 /" index itself with `getNextProject` and `getProjectIndex` from `data/portfolio.ts`. For the seeded studies that is correct; for a reordered, added or removed one it is not. Minimal option: add two optional props to the component, `next` and `index`, defaulting to today's lookups, and pass them from the pages (needs the UI freeze guard lifted).
