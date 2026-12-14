import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth/auth";

/**
 * Better Auth's endpoints under /api/auth/*: sign-in, sign-out, session, two-factor and passkeys, and the admin
 * plugin's user management (which needs an admin session). Sign-up is disabled in the configuration, so there is
 * no public way to create an account. Rate limits for these paths are set in server/auth/auth.ts.
 */
export const { GET, POST } = toNextJsHandler(auth);
