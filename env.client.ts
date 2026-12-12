import { z } from "zod";

/**
 * Public configuration for Client Components. No `server-only` here on purpose:
 * only NEXT_PUBLIC_* values belong in this file, and they are visible to every visitor.
 *
 * Next inlines NEXT_PUBLIC_* at build time only for literal `process.env.NEXT_PUBLIC_X`
 * references, so they are read with dot access, one by one (never `process.env[name]`
 * and never a spread). Nothing is parsed at import time; call `getClientEnv()`.
 */
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- the only way to declare process.env keys
  namespace NodeJS {
    interface ProcessEnv {
      NEXT_PUBLIC_TURNSTILE_SITE_KEY?: string;
      NEXT_PUBLIC_APP_URL?: string;
    }
  }
}

const schema = z.strictObject({
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1),
  NEXT_PUBLIC_APP_URL: z.url(),
});

export type ClientEnv = z.infer<typeof schema>;

const read = (value: string | undefined) => (value === "" ? undefined : value);

let memo: ClientEnv | undefined;

/** Parses once. On failure the Error names only the invalid keys, never values. */
export function getClientEnv(): ClientEnv {
  if (memo) return memo;

  const result = schema.safeParse({
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: read(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY),
    NEXT_PUBLIC_APP_URL: read(process.env.NEXT_PUBLIC_APP_URL),
  });
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map((issue) => String(issue.path[0] ?? "(root)")))];
    throw new Error(`Invalid public environment configuration. Fix these variables: ${keys.join(", ")}`);
  }
  memo = result.data;
  return memo;
}
