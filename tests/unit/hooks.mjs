import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const MOCKS = { "@/server/db/redis": "tests/unit/mock-redis.ts" };

// The Neon driver is replaced for every importer, drizzle included, so the real db code runs on a
// recording fake pool. The fake re-exports the real package, so it is let through to it.
const NEON_MOCK = new URL("mock-neon.ts", import.meta.url).href;
// react-dom/server refuses to load under the react-server condition these tests run with (Next handles that in
// route handlers; a real build was checked by hand). The sender tests use a stand-in render.
const EMAIL_MOCK = new URL("mock-react-email.ts", import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  // Next ships CommonJS entry points without an "exports" map, which Node's ESM resolver needs spelled out.
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier === "@neondatabase/serverless" && context.parentURL !== NEON_MOCK) {
    return nextResolve(NEON_MOCK, context);
  }
  if (specifier === "@react-email/components") return nextResolve(EMAIL_MOCK, context);
  // TypeScript and Next resolve "./schema" to ./schema.ts or ./schema/index.ts; Node's ESM resolver does not.
  if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier) && context.parentURL?.startsWith("file:")) {
    for (const candidate of [`${specifier}.ts`, `${specifier}/index.ts`]) {
      const url = new URL(candidate, context.parentURL);
      if (existsSync(url)) return nextResolve(url.href, context);
    }
  }
  if (!specifier.startsWith("@/")) return nextResolve(specifier, context);
  const target = MOCKS[specifier] ?? specifier.slice(2);
  const path = /\.\w+$/.test(target) ? target : `${target}.ts`;
  return nextResolve(new URL(path, root).href, context);
}

export const rootPath = fileURLToPath(root);
