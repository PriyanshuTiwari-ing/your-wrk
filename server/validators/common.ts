import "server-only";
import { z } from "@/shared/zod";

/** Validators shared by the server's routes and actions. Unknown keys are rejected; every string has a maximum. */

export const Uuid = z.uuid();

/** Lower-case words joined by single hyphens, as the case_studies_slug_check constraint requires. */
export const Slug = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

/** The (created_at, id) of the last row of a page. `createdAt` keeps microseconds, so it stays a string. */
export const Cursor = z.strictObject({ createdAt: z.iso.datetime(), id: Uuid });
export type Cursor = z.infer<typeof Cursor>;

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify({ createdAt: cursor.createdAt, id: cursor.id }), "utf8").toString("base64url");
}

/** A cursor as it travels in a URL or a request: base64url of the JSON. Decodes and validates it in one step. */
export const CursorToken = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[A-Za-z0-9_-]+$/)
  .transform((token, ctx) => {
    try {
      return JSON.parse(Buffer.from(token, "base64url").toString("utf8")) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Invalid cursor." });
      return z.NEVER;
    }
  })
  .pipe(Cursor);

/** 1..50, default 20. Coerces a query-string value. */
export const PageLimit = z.coerce.number().int().min(1).max(50).default(20);

/** A uuid v4 (36 characters) or a 16..64 character token of letters, digits, `_` and `-`. */
export const IdempotencyKey = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);
