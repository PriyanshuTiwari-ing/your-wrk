import { z } from "zod";

/**
 * Import `z` from here in every new schema file, never from "zod" directly.
 *
 * `jitless: true` stops Zod compiling validators with `new Function`, which a strict
 * Content-Security-Policy (no 'unsafe-eval') would otherwise report or block in the browser.
 * It applies to the whole process, so server and client schemas behave the same.
 *
 * No `server-only` import: this file must be importable from Client Components.
 */
z.config({ jitless: true });

export { z };
