import "server-only";

/**
 * A coarse browser family from the User-Agent header, for the inquiry record. The full header is never
 * stored: it is a fingerprint. Order matters, because Edge, Opera and Chrome all also say "Safari".
 */
export function userAgentFamily(userAgent: string | null): string | null {
  if (!userAgent) return null;
  if (/bot|crawler|spider|curl|wget|python-requests|httpclient/i.test(userAgent)) return "Bot";
  if (/\bEdg(e|A|iOS)?\//.test(userAgent)) return "Edge";
  if (/\bOPR\/|\bOpera\b/.test(userAgent)) return "Opera";
  if (/\bFirefox\/|\bFxiOS\//.test(userAgent)) return "Firefox";
  if (/\bChrome\/|\bCriOS\//.test(userAgent)) return "Chrome";
  if (/\bSafari\//.test(userAgent)) return "Safari";
  return "Other";
}
