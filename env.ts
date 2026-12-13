import "server-only";
import { z } from "zod";

/**
 * The only place server code reads process.env (next.config.ts is exempt: it
 * loads before the app and cannot import this).
 *
 * Absent optional values keep their feature off, which is the fail-open design
 * of the rate limiter: no Upstash credentials means no limiting, with one
 * warning. A value that is present but wrong is a misconfiguration, so it throws
 * at startup instead of being quietly ignored.
 */
const schema = z
  .strictObject({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    /** Canonical origin of the app, with scheme (for example "https://savriol.com"). Mutating requests must come from it. */
    APP_URL: z.url({ protocol: /^https?$/ }).optional(),
    /** Public host of the deployed site, without scheme (for example "savriol.com"). */
    SITE_HOST: z.string().min(1).optional(),
    /** HMAC key for hashing client IPs in rate-limit keys. */
    RATE_LIMIT_SECRET: z.string().min(32).optional(),
    UPSTASH_REDIS_REST_URL: z.url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
    /** Cloudflare Turnstile site key (public). Setting it adds challenges.cloudflare.com to script-src and frame-src. */
    TURNSTILE_SITE_KEY: z.string().min(1).optional(),
    /** R2 S3 endpoint for browser uploads. Added to connect-src. https only. */
    R2_ENDPOINT: z.url({ protocol: /^https$/ }).optional(),
    /** Public base URL for R2 images. Added to img-src. https only. */
    R2_PUBLIC_BASE_URL: z.url({ protocol: /^https$/ }).optional(),
    /** Error-tracking DSN. With it set and @sentry/nextjs installed, lib/log/report.ts also forwards errors to Sentry. */
    SENTRY_DSN: z.url({ protocol: /^https$/ }).optional(),
    /** Svix signing secret of the Resend webhook ("whsec_..."). Without it the webhook endpoint answers 503. */
    RESEND_WEBHOOK_SECRET: z.string().startsWith("whsec_").min(12).optional(),
    /** Minimum severity written by lib/log/logger.ts. */
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    /** "1" enforces the CSP; "0" keeps it report-only. */
    CSP_ENFORCE: z.enum(["0", "1"]).default("0"),
    /** Analytics stays off until the EU legal review is done. */
    ANALYTICS_ENABLED: z.enum(["0", "1"]).default("0"),
  })
  .refine(
    // Rate limiting is configured by all three variables or by none. A partial
    // set would leave the limiter silently off while credentials look configured.
    (e) => {
      const set = [e.UPSTASH_REDIS_REST_URL, e.UPSTASH_REDIS_REST_TOKEN, e.RATE_LIMIT_SECRET].filter(Boolean).length;
      return set === 0 || set === 3;
    },
    {
      error:
        "UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN and RATE_LIMIT_SECRET must be set together, or none of them",
      path: ["RATE_LIMIT_SECRET"],
    },
  )
  .refine(
    // Switching analytics on without somewhere to count would silently do nothing.
    (e) => e.ANALYTICS_ENABLED === "0" || Boolean(e.SITE_HOST && e.UPSTASH_REDIS_REST_URL),
    {
      error: "ANALYTICS_ENABLED=1 requires SITE_HOST and the Upstash variables",
      path: ["ANALYTICS_ENABLED"],
    },
  );

/** `KEY=` in a .env file arrives as "", which means "not set". */
const read = (value: string | undefined) => (value === "" ? undefined : value);

export const env = schema.parse({
  NODE_ENV: read(process.env["NODE_ENV"]),
  APP_URL: read(process.env["APP_URL"]),
  SITE_HOST: read(process.env["SITE_HOST"]),
  RATE_LIMIT_SECRET: read(process.env["RATE_LIMIT_SECRET"]),
  UPSTASH_REDIS_REST_URL: read(process.env["UPSTASH_REDIS_REST_URL"]),
  UPSTASH_REDIS_REST_TOKEN: read(process.env["UPSTASH_REDIS_REST_TOKEN"]),
  TURNSTILE_SITE_KEY: read(process.env["TURNSTILE_SITE_KEY"]),
  R2_ENDPOINT: read(process.env["R2_ENDPOINT"]),
  R2_PUBLIC_BASE_URL: read(process.env["R2_PUBLIC_BASE_URL"]),
  SENTRY_DSN: read(process.env["SENTRY_DSN"]),
  RESEND_WEBHOOK_SECRET: read(process.env["RESEND_WEBHOOK_SECRET"]),
  LOG_LEVEL: read(process.env["LOG_LEVEL"]),
  CSP_ENFORCE: read(process.env["CSP_ENFORCE"]),
  ANALYTICS_ENABLED: read(process.env["ANALYTICS_ENABLED"]),
});
