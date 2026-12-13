import "server-only";
/**
 * Cache tags for the public case-study pages. The CMS invalidates them after a change (`updateTag` in its Server
 * Actions); the cached public reads are tagged with the same names. One place, so the two cannot drift apart.
 */
export const CASE_STUDIES_TAG = "case-studies";
export const caseStudyTag = (slug: string): string => `case-study:${slug}`;
