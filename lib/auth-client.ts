import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/react";
import { adminClient, twoFactorClient } from "better-auth/client/plugins";

/**
 * Browser-side Better Auth client for the admin pages. Import it only from there: it pulls the passkey and
 * two-factor client code, which the public site must not download. It talks to /api/auth on the same origin,
 * so it needs no base URL.
 */
export const authClient = createAuthClient({
  plugins: [adminClient(), twoFactorClient(), passkeyClient()],
});
