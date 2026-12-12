# CLAUDE.md

Personal portfolio for Priyanshu Tiwari, which also serves as proof of craft for the Savriol studio.
Stack: Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS v4 (no config file), motion (`motion/react`), lenis (`lenis/react`), next-themes, lucide-react.

Before touching UI, CSS, motion or copy:
1. `DESIGN.md` is the visual authority (tokens, type scale, 4/8 grid, motion timings).
2. `CONTENT_BRIEF.md` is the only source of copy. Edit it first, then `data/portfolio.ts`.
3. Follow `.claude/skills/studio-portfolio-craft/SKILL.md` (bans + QA). Keep `.agents/skills/...` identical.

Rules: Server Components by default and client islands only at the leaves. No raw hex in components. No `space-x/y`. Use `gap-*`. Placeholder content lives in typed `[SLOT]` fields and is listed in `WALKTHROUGH.md`.
Before done: `npx tsc --noEmit && npm run lint && npm run build`, plus the browser checks in the skill.
