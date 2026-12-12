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
    /** Public host of the deployed site, without scheme (for example "savriol.com"). */
    SITE_HOST: z.string().min(1).optional(),
    /** HMAC key for hashing client IPs in rate-limit keys. */
    RATE_LIMIT_SECRET: z.string().min(32).optional(),
    UPSTASH_REDIS_REST_URL: z.url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
    /** Resend API key, sender and recipient for /api/contact. All three or none; with none the form answers 503. */
    RESEND_API_KEY: z.string().min(1).optional(),
    CONTACT_FROM_EMAIL: z.string().max(254).optional(),
    CONTACT_TO_EMAIL: z.email().max(254).optional(),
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
    // A partial email configuration would accept messages and silently drop them.
    (e) => {
      const set = [e.RESEND_API_KEY, e.CONTACT_FROM_EMAIL, e.CONTACT_TO_EMAIL].filter(Boolean).length;
      return set === 0 || set === 3;
    },
    {
      error: "RESEND_API_KEY, CONTACT_FROM_EMAIL and CONTACT_TO_EMAIL must be set together, or none of them",
      path: ["RESEND_API_KEY"],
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
  SITE_HOST: read(process.env["SITE_HOST"]),
  RATE_LIMIT_SECRET: read(process.env["RATE_LIMIT_SECRET"]),
  UPSTASH_REDIS_REST_URL: read(process.env["UPSTASH_REDIS_REST_URL"]),
  UPSTASH_REDIS_REST_TOKEN: read(process.env["UPSTASH_REDIS_REST_TOKEN"]),
  RESEND_API_KEY: read(process.env["RESEND_API_KEY"]),
  CONTACT_FROM_EMAIL: read(process.env["CONTACT_FROM_EMAIL"]),
  CONTACT_TO_EMAIL: read(process.env["CONTACT_TO_EMAIL"]),
  CSP_ENFORCE: read(process.env["CSP_ENFORCE"]),
  ANALYTICS_ENABLED: read(process.env["ANALYTICS_ENABLED"]),
});
