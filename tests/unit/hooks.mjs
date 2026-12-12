import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const MOCKS = { "@/server/db/redis": "tests/unit/mock-redis.ts" };

export async function resolve(specifier, context, nextResolve) {
  // Next ships CommonJS entry points without an "exports" map, which Node's ESM resolver needs spelled out.
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (!specifier.startsWith("@/")) return nextResolve(specifier, context);
  const target = MOCKS[specifier] ?? specifier.slice(2);
  const path = /\.\w+$/.test(target) ? target : `${target}.ts`;
  return nextResolve(new URL(path, root).href, context);
}

export const rootPath = fileURLToPath(root);
