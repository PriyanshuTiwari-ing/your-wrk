/**
 * Obviously fake values for every required variable in env.ts. They let the build, the
 * unit tests, Playwright and CI run without any real service or secret. They are not
 * secrets and never work against a real provider: the Redis URL points at a closed local
 * port and every host ends in .invalid.
 *
 * Data only, with no ESM-only syntax, because Playwright loads its config as CommonJS and
 * imports this file. To print the values, use scripts/print-dummy-env.mjs.
 */
export const dummyEnv = {
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgres://savriol_app:ci-dummy@127.0.0.1:5432/savriol",
  DATABASE_URL_AUTH: "postgres://savriol_auth:ci-dummy@127.0.0.1:5432/savriol",
  UPSTASH_REDIS_REST_URL: "http://127.0.0.1:9",
  UPSTASH_REDIS_REST_TOKEN: "ci-dummy-upstash-token-000000",
  RESEND_API_KEY: "re_ci_dummy_not_a_real_key",
  RESEND_WEBHOOK_SECRET: "whsec_ci_dummy_not_a_real_secret",
  EMAIL_FROM: "Savriol CI <ci@example.invalid>",
  FOUNDER_EMAIL: "founder@example.invalid",
  TURNSTILE_SECRET_KEY: "ci-dummy-turnstile",
  BETTER_AUTH_SECRET: "ci-dummy-better-auth-secret-00000000",
  BETTER_AUTH_URL: "http://localhost:3000",
  R2_ACCOUNT_ID: "ci-dummy-account",
  R2_ACCESS_KEY_ID: "ci-dummy-access-key",
  R2_SECRET_ACCESS_KEY: "ci-dummy-secret-key",
  R2_BUCKET: "ci-dummy-bucket",
  R2_PUBLIC_BASE_URL: "https://media.example.invalid",
  CRON_SECRET: "ci-dummy-cron-secret-00000000000000",
  IP_HASH_SECRET: "ci-dummy-ip-hash-secret-0000000000",
  RATE_LIMIT_SECRET: "ci-dummy-rate-limit-secret-00000000",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "ci-dummy-site-key",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
};
