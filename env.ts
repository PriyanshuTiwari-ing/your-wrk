import "server-only";
import { z } from "zod";

/**
 * The only place server code reads process.env (next.config.ts is exempt: it
 * loads before the app and cannot import this).
 *
 * Every variable below is required unless marked `.optional()` or given a
 * default. A missing or malformed value fails fast: `getEnv()` throws an Error
 * that lists only the offending key names, never their values.
 *
 * Nothing is parsed at import time. The first call to `getEnv()` (or the first
 * property read on `env`) parses and memoizes, and `npm run build` calls it
 * through scripts/check-env.mjs so a bad configuration fails the build.
 */
const schema = z.strictObject({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  /** Canonical public URL of the site, for example https://savriol.com. */
  APP_URL: z.url(),

  /** Pooled connection, login role savriol_app. */
  DATABASE_URL: z.url(),
  /** Pooled connection, login role savriol_auth (Better Auth only). */
  DATABASE_URL_AUTH: z.url(),
  /** Unpooled connection, owner role. Optional at runtime, required by the database scripts. */
  DATABASE_URL_MIGRATE: z.url().optional(),

  UPSTASH_REDIS_REST_URL: z.url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(20),

  RESEND_API_KEY: z.string().startsWith("re_"),
  RESEND_WEBHOOK_SECRET: z.string().startsWith("whsec_"),
  /** Sender, for example "Savriol <hello@example.com>". */
  EMAIL_FROM: z.string().min(3).max(254),
  FOUNDER_EMAIL: z.email(),

  TURNSTILE_SECRET_KEY: z.string().min(10),

  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),

  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1),
  R2_PUBLIC_BASE_URL: z.url(),

  CRON_SECRET: z.string().min(32),
  IP_HASH_SECRET: z.string().min(32),

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug"]).default("info"),

  // Existing keys that current code still reads. Step 0.7 moves their readers onto the keys above
  // (RATE_LIMIT_SECRET -> IP_HASH_SECRET, CONTACT_* -> EMAIL_FROM / FOUNDER_EMAIL) and removes them.
  /** Public host without scheme, used by analytics hashing. */
  SITE_HOST: z.string().min(1).optional(),
  /** HMAC key for hashing client IPs in rate-limit keys. */
  RATE_LIMIT_SECRET: z.string().min(32),
  CONTACT_FROM_EMAIL: z.string().max(254).optional(),
  CONTACT_TO_EMAIL: z.email().max(254).optional(),
  /** "1" enforces the CSP; "0" keeps it report-only. */
  CSP_ENFORCE: z.enum(["0", "1"]).default("0"),
  /** Analytics stays off until the EU legal review is done. */
  ANALYTICS_ENABLED: z.enum(["0", "1"]).default("0"),
})
  .refine(
    // The contact route needs both addresses or neither.
    (e) => Boolean(e.CONTACT_FROM_EMAIL) === Boolean(e.CONTACT_TO_EMAIL),
    {
      error: "CONTACT_FROM_EMAIL and CONTACT_TO_EMAIL must be set together, or neither",
      path: ["CONTACT_FROM_EMAIL"],
    },
  )
  .refine(
    // Switching analytics on without a host to hash against would silently do nothing.
    (e) => e.ANALYTICS_ENABLED === "0" || Boolean(e.SITE_HOST),
    {
      error: "ANALYTICS_ENABLED=1 requires SITE_HOST",
      path: ["ANALYTICS_ENABLED"],
    },
  );

export type Env = z.infer<typeof schema>;

/** `KEY=` in a .env file arrives as "", which means "not set". */
const read = (value: string | undefined) => (value === "" ? undefined : value);

/** Explicit reads, never a spread of process.env. */
function readEnv() {
  return {
    NODE_ENV: read(process.env["NODE_ENV"]),
    APP_URL: read(process.env["APP_URL"]),
    DATABASE_URL: read(process.env["DATABASE_URL"]),
    DATABASE_URL_AUTH: read(process.env["DATABASE_URL_AUTH"]),
    DATABASE_URL_MIGRATE: read(process.env["DATABASE_URL_MIGRATE"]),
    UPSTASH_REDIS_REST_URL: read(process.env["UPSTASH_REDIS_REST_URL"]),
    UPSTASH_REDIS_REST_TOKEN: read(process.env["UPSTASH_REDIS_REST_TOKEN"]),
    RESEND_API_KEY: read(process.env["RESEND_API_KEY"]),
    RESEND_WEBHOOK_SECRET: read(process.env["RESEND_WEBHOOK_SECRET"]),
    EMAIL_FROM: read(process.env["EMAIL_FROM"]),
    FOUNDER_EMAIL: read(process.env["FOUNDER_EMAIL"]),
    TURNSTILE_SECRET_KEY: read(process.env["TURNSTILE_SECRET_KEY"]),
    BETTER_AUTH_SECRET: read(process.env["BETTER_AUTH_SECRET"]),
    BETTER_AUTH_URL: read(process.env["BETTER_AUTH_URL"]),
    R2_ACCOUNT_ID: read(process.env["R2_ACCOUNT_ID"]),
    R2_ACCESS_KEY_ID: read(process.env["R2_ACCESS_KEY_ID"]),
    R2_SECRET_ACCESS_KEY: read(process.env["R2_SECRET_ACCESS_KEY"]),
    R2_BUCKET: read(process.env["R2_BUCKET"]),
    R2_PUBLIC_BASE_URL: read(process.env["R2_PUBLIC_BASE_URL"]),
    CRON_SECRET: read(process.env["CRON_SECRET"]),
    IP_HASH_SECRET: read(process.env["IP_HASH_SECRET"]),
    LOG_LEVEL: read(process.env["LOG_LEVEL"]),
    SITE_HOST: read(process.env["SITE_HOST"]),
    RATE_LIMIT_SECRET: read(process.env["RATE_LIMIT_SECRET"]),
    CONTACT_FROM_EMAIL: read(process.env["CONTACT_FROM_EMAIL"]),
    CONTACT_TO_EMAIL: read(process.env["CONTACT_TO_EMAIL"]),
    CSP_ENFORCE: read(process.env["CSP_ENFORCE"]),
    ANALYTICS_ENABLED: read(process.env["ANALYTICS_ENABLED"]),
  };
}

let memo: Env | undefined;

/**
 * Parses the environment once and returns it. On failure it throws an Error
 * whose message lists only the invalid key names (never values).
 */
export function getEnv(): Env {
  if (memo) return memo;

  const result = schema.safeParse(readEnv());
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map((issue) => String(issue.path[0] ?? "(root)")))];
    throw new Error(`Invalid environment configuration. Fix these variables: ${keys.join(", ")}`);
  }
  memo = result.data;
  return memo;
}

/**
 * Lazy view of getEnv(), so `env.X` keeps working for existing importers
 * without parsing at module load.
 */
export const env: Env = new Proxy({} as Env, {
  get: (_target, property: string) => getEnv()[property as keyof Env],
});
