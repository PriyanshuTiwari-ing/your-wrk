import "server-only";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin, twoFactor } from "better-auth/plugins";
import { getEnv } from "@/env";
import { auditSecurityEvents, auditTwoFactorEnabled, requireFreshForSensitivePaths } from "@/server/auth/hooks";
import { FRESH_AGE_SECONDS } from "@/server/auth/policy";
import { createSecondaryStorage } from "@/server/auth/secondary-storage";
import { authDb } from "@/server/db/client";
import { getRedis } from "@/server/db/redis";
import * as authSchema from "@/server/db/schema/auth";

/**
 * Admin authentication. Invite-only: sign-up is disabled, accounts are created by an admin (the admin plugin)
 * or by the seed, and there are no social providers. Passwords are 12 to 128 characters; two-factor and
 * passkeys are available. Better Auth connects as `savriol_auth`, which can reach only the auth tables.
 *
 * Option names are the ones of the installed Better Auth 1.7.30. Differences from older documentation:
 *  - `secondaryStorage` needs `increment` and `getAndDelete` as well as get, set and delete (see secondary-storage.ts).
 *  - Sessions are also written to the database (`storeSessionInDatabase`): with a secondary storage configured they
 *    would otherwise live only in Redis, and a Redis outage would sign every admin out and defeat revocation.
 *  - Passkeys come from the separate `@better-auth/passkey` package.
 *  - The client IP for rate limits is read from x-real-ip, then x-forwarded-for: both are set by Vercel, which is
 *    the only reason they can be trusted (see server/security/client-ip.ts).
 */

const env = getEnv();
const redis = getRedis();
if (!redis) throw new Error("Redis is required for authentication rate limits");

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: [env.APP_URL],

  database: drizzleAdapter(authDb, { provider: "pg", schema: authSchema }),
  secondaryStorage: createSecondaryStorage(redis),

  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 12,
    freshAge: FRESH_AGE_SECONDS,
    storeSessionInDatabase: true,
    cookieCache: { enabled: true, maxAge: 300 },
  },

  advanced: {
    cookiePrefix: "savriol",
    useSecureCookies: env.NODE_ENV === "production",
    defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
    ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] },
  },

  rateLimit: {
    enabled: true,
    storage: "secondary-storage",
    window: 60,
    max: 20,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/two-factor/*": { window: 60, max: 5 },
    },
  },

  hooks: { before: requireFreshForSensitivePaths, after: auditSecurityEvents },
  databaseHooks: { user: { update: { after: auditTwoFactorEnabled } } },

  plugins: [
    admin({ defaultRole: "user", adminRoles: ["admin"] }),
    twoFactor({ issuer: "Savriol" }),
    passkey({ rpName: "Savriol", rpID: new URL(env.APP_URL).hostname }),
    nextCookies(), // always last: it must see the cookies the other plugins set
  ],
});
