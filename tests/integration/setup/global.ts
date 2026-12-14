import type { TestProject } from "vitest/node";
import { startPostgres } from "./postgres.ts";
import { startRedis } from "./redis.ts";

declare module "vitest" {
  export interface ProvidedContext {
    pgUrls: { owner: string; app: string; auth: string };
    redisRest: { url: string; token: string };
  }
}

// Superuser credentials never leave postgres.ts: only owner/app/auth URLs are provided.
export default async function setup(project: TestProject) {
  const [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  project.provide("pgUrls", pg.urls);
  project.provide("redisRest", redis.rest);
  return async () => {
    await Promise.all([pg.stop(), redis.stop()]);
  };
}
