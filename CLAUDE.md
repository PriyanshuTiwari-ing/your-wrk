# CLAUDE.md

Personal portfolio for Priyanshu Tiwari, which also serves as proof of craft for the Savriol studio.
Stack: Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS v4 (no config file), motion (`motion/react`), lenis (`lenis/react`), next-themes, lucide-react.

Before touching UI, CSS, motion or copy:
1. `DESIGN.md` is the visual authority (tokens, type scale, 4/8 grid, motion timings).
2. `CONTENT_BRIEF.md` is the only source of copy. Edit it first, then `data/portfolio.ts`.
3. Follow `.claude/skills/studio-portfolio-craft/SKILL.md` (bans + QA). Keep `.agents/skills/...` identical.

Rules: Server Components by default and client islands only at the leaves. No raw hex in components. No `space-x/y`. Use `gap-*`. Placeholder content lives in typed `[SLOT]` fields and is listed in `WALKTHROUGH.md`.
Before done: `npx tsc --noEmit && npm run lint && npm run build`, plus the browser checks in the skill.

## Backend rules
Backend track: progress in `docs/backend/PROGRESS.md`, inventory in `docs/backend/AUDIT.md`, baseline in `docs/backend/BASELINE.md`.
1. One sub-step at a time, one commit each, ticked in `PROGRESS.md` in the same commit. Read every file fully before editing it and every file that imports it; if the repo contradicts the step, stop and report.
2. Frozen UI (edit only when a sub-step names the file; changes must be visually invisible, CLS 0): `components/**` (including the motion, Lenis and theme islands in `components/islands/`), `app/globals.css`, `app/fonts/**`, `lib/motion.ts`. Never weaken CSP, HSTS, COOP, CORP, Permissions-Policy or Referrer-Policy; add a CSP source only when a step says so.
3. Layout: no `src/`. Server code in `server/**`, routes in `app/**`, both at the repo root.
4. Next 16: `await` cookies(), headers(), draftMode(), params and searchParams, and never call them inside `'use cache'`. `proxy.ts` stays light (no database).
5. Server-only modules start with `import 'server-only'`; secrets never reach Client Components.
6. Server Actions validate every argument with Zod, re-check authorization inside, and return typed results. Cache: `updateTag` in actions, `revalidateTag(tag, 'max')` elsewhere.
7. SQL only through Drizzle with bound parameters, no `sql.raw`. Client errors never carry stack traces, SQL or driver messages.
8. No TODOs, stubs or mocked security checks. Add a dependency only when a step names it, pinned.
9. Finish with `npx tsc --noEmit && npm run lint` plus the step's checks, then end the reply with `Ready for next step: `.
10. Hooks in `.claude/settings.json`: `ui-freeze-guard` denies edits to the frozen paths; `stop-typecheck` runs `tsc` when a turn ends. To edit a frozen file a step names, ask the user to lift the guard.
