import "server-only";
import { getEnv } from "@/env";
import { clientIp } from "@/server/security/client-key";

/**
 * The visitor's IP address and its keyed hash.
 *
 * Trust: x-real-ip and x-forwarded-for are plain request headers, so they can be forged by anyone who
 * reaches the app directly. They are trusted only because the app is deployed behind Vercel, which sets
 * x-real-ip itself and puts the real client address first in x-forwarded-for. Do not move the app behind
 * a proxy that passes client-supplied values through without checking that this still holds.
 *
 * Only the hash is ever stored. The raw address lives in memory for the length of the request, and is
 * passed on only to the Turnstile check, which needs it.
 */

/** x-real-ip, else the first x-forwarded-for entry, else 0.0.0.0. Reuses the rate limiter's logic. */
export const getClientIp = clientIp;

let cached: { secret: string; key: Promise<CryptoKey> } | undefined;

function hmacKey(secret: string): Promise<CryptoKey> {
  if (cached?.secret !== secret) {
    cached = {
      secret,
      key: crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
        "sign",
      ]),
    };
  }
  return cached.key;
}

/** HMAC-SHA-256 of the IP under IP_HASH_SECRET, as 64 lower-case hex characters (fits `inquiries.ip_hash`). */
export async function hashIp(ip: string): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(getEnv().IP_HASH_SECRET),
    new TextEncoder().encode(ip),
  );
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
