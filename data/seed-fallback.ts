/**
 * The content the database is seeded from, re-exported for the runtime fallback (used when the database
 * has no case studies or cannot be reached). It re-exports data/portfolio.ts and never copies it, so the
 * seed, the fallback and the frontend cannot drift apart.
 */
export { projects, getProject, getNextProject, getProjectIndex } from "./portfolio";
export type { Metric, Project, ProjectVisual, Url } from "./portfolio";
