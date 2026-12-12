// Node module hook for the unit tests: resolves the `@/` alias (tsconfig paths) and swaps
// the real Upstash client for an in-memory mock. Loaded with `node --import`.
import { register } from "node:module";

register("./hooks.mjs", import.meta.url);
