/**
 * Privacy-preserving rate-limit key: an HMAC of the client IP, never the IP.
 * The raw address exists only in memory for the duration of this call.
 */

const FALLBACK_IP = "0.0.0.0";
const KEY_LENGTH = 22; // 22 base64url characters = 132 bits
const MIN_SECRET_LENGTH = 32;

/** x-real-ip, else the first x-forwarded-for entry, else 0.0.0.0. */
export function clientIp(headers: Headers): string {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;

  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;

  return FALLBACK_IP;
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

let cached: { secret: string; key: Promise<CryptoKey> } | undefined;

function hmacKey(secret: string): Promise<CryptoKey> {
  if (cached?.secret !== secret) {
    cached = {
      secret,
      key: crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      ),
    };
  }
  return cached.key;
}

/** Throws if RATE_LIMIT_SECRET is missing or shorter than 32 characters. The message never contains the secret. */
export async function clientKey(req: Request): Promise<string> {
  const secret = process.env.RATE_LIMIT_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`RATE_LIMIT_SECRET must be set and at least ${MIN_SECRET_LENGTH} characters`);
  }

  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    new TextEncoder().encode(clientIp(req.headers)),
  );
  return base64url(new Uint8Array(signature)).slice(0, KEY_LENGTH);
}
