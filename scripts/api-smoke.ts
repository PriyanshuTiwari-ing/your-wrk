/**
 * API smoke test: every route under app/api gets a wrong method, malformed JSON
 * and an oversized body, and every response (all of them, not just the failures)
 * is checked for leaks and for the standard headers.
 *
 *   npx tsx scripts/api-smoke.ts                      # against http://localhost:3000
 *   BASE_URL=http://localhost:3000 npx tsx scripts/api-smoke.ts --analytics
 *
 * The server must be running (`npm run build && npm start`). Pass --analytics
 * when it runs with ANALYTICS_ENABLED=1: with analytics off, /api/rum and
 * /api/collect answer 204 to everything before looking at the body, by design.
 * The webhook needs RESEND_WEBHOOK_SECRET set on the server (else it is 503).
 *
 * Each request carries a random x-real-ip, so the per-IP limits (5 per 10
 * minutes on intake) are never what is being tested and a re-run does not 429.
 * Exits 1 if any assertion fails.
 */

const BASE = (process.env["BASE_URL"] ?? "http://localhost:3000").replace(/\/$/, "");
const ANALYTICS = process.argv.includes("--analytics") || process.env["ANALYTICS"] === "1";

type Route = {
  path: string;
  /** Methods the route implements. */
  allow: string[];
  /** JSON-ish body the route reads, and its limit in bytes. */
  contentType: string;
  maxBytes: number;
  /** Expected status for malformed JSON and for a body one KB over the limit. */
  malformed: number;
  oversized: number;
  /** Extra headers every request to this route needs to get past authentication. */
  headers?: Record<string, string>;
};

const analyticsOff = !ANALYTICS;

const ROUTES: Route[] = [
  { path: "/api/inquiries", allow: ["POST"], contentType: "application/json", maxBytes: 16 * 1024, malformed: 400, oversized: 413 },
  { path: "/api/rum", allow: ["POST"], contentType: "application/json", maxBytes: 8 * 1024, malformed: analyticsOff ? 204 : 400, oversized: analyticsOff ? 204 : 413 },
  { path: "/api/collect", allow: ["POST"], contentType: "application/json", maxBytes: 16 * 1024, malformed: analyticsOff ? 204 : 400, oversized: analyticsOff ? 204 : 413 },
  { path: "/api/csp-report", allow: ["POST"], contentType: "application/csp-report", maxBytes: 8 * 1024, malformed: 400, oversized: 413 },
  // Signed requests only: an unsigned malformed body is a 401 (authenticity is checked before content); size is checked first.
  {
    path: "/api/webhooks/resend",
    allow: ["POST"],
    contentType: "application/json",
    maxBytes: 64 * 1024,
    malformed: 401,
    oversized: 413,
    headers: { "svix-id": "msg_smoke00000000000", "svix-timestamp": "1", "svix-signature": "v1,AAAA" },
  },
];

/** Things a response body must never contain: stack frames, error class names, database or driver names, SQL. */
const LEAKS: { label: string; test: (body: string) => boolean }[] = [
  { label: '"at "', test: (body) => body.includes("at ") },
  { label: '"Error:"', test: (body) => body.includes("Error:") },
  { label: '"postgres"', test: (body) => body.toLowerCase().includes("postgres") },
  { label: '"neon"', test: (body) => body.toLowerCase().includes("neon") },
  { label: '"select "', test: (body) => body.toLowerCase().includes("select ") },
];

let checks = 0;
const failures: string[] = [];

function check(condition: boolean, message: string) {
  checks++;
  if (!condition) failures.push(message);
}

const randomIp = () => `10.${String(Math.floor(Math.random() * 256))}.${String(Math.floor(Math.random() * 256))}.${String(1 + Math.floor(Math.random() * 254))}`;

async function call(label: string, route: Route, init: { method: string; contentType?: string; body?: string }) {
  const headers: Record<string, string> = {
    origin: BASE, // same-origin: the origin checks are not what is under test
    "x-real-ip": randomIp(),
    ...route.headers,
  };
  if (init.contentType) headers["content-type"] = init.contentType;

  const response = await fetch(BASE + route.path, {
    method: init.method,
    headers,
    ...(init.body === undefined ? {} : { body: init.body }),
  });
  const body = await response.text();
  const name = `${init.method} ${route.path} (${label})`;

  // Applies to every response, success or failure.
  check(response.headers.get("x-content-type-options") === "nosniff", `${name}: missing X-Content-Type-Options: nosniff`);
  check(Boolean(response.headers.get("cache-control")?.includes("no-store")), `${name}: Cache-Control is not no-store`);
  check(Boolean(response.headers.get("x-request-id")), `${name}: missing x-request-id`);
  for (const leak of LEAKS) check(!leak.test(body), `${name}: body contains ${leak.label}: ${JSON.stringify(body.slice(0, 120))}`);
  if (body) check(response.headers.get("content-type")?.includes("application/json") === true, `${name}: body is not JSON`);

  return { response, name };
}

async function main() {
  for (const route of ROUTES) {
    // Wrong methods: 405 with Allow listing exactly what is implemented.
    for (const method of ["GET", "PUT", "PATCH", "DELETE"]) {
      const { response, name } = await call("wrong method", route, { method });
      check(response.status === 405, `${name}: expected 405, got ${String(response.status)}`);
      const allow = (response.headers.get("allow") ?? "").split(",").map((value) => value.trim());
      check(route.allow.every((method) => allow.includes(method)), `${name}: Allow is "${allow.join(", ")}", missing ${route.allow.join(", ")}`);
      check(!allow.includes("GET") || route.allow.includes("GET"), `${name}: Allow advertises GET`);
    }
    {
      const { response, name } = await call("options", route, { method: "OPTIONS" });
      check(response.status === 204, `${name}: expected 204, got ${String(response.status)}`);
      const allow = response.headers.get("allow") ?? "";
      check(allow.includes("POST") && !allow.includes("PUT") && !allow.includes("DELETE"), `${name}: Allow is "${allow}"`);
    }

    // Malformed JSON.
    {
      const { response, name } = await call("malformed json", route, { method: "POST", contentType: route.contentType, body: '{"broken": ' });
      check(response.status === route.malformed, `${name}: expected ${String(route.malformed)}, got ${String(response.status)}`);
    }

    // One KB over the limit.
    {
      const body = JSON.stringify({ pad: "x".repeat(route.maxBytes + 1024) });
      const { response, name } = await call("oversized", route, { method: "POST", contentType: route.contentType, body });
      check(response.status === route.oversized, `${name}: expected ${String(route.oversized)}, got ${String(response.status)}`);
    }

    // Wrong content type (not on the webhook: it verifies the signature first, so this would be 401).
    if (!route.headers) {
      const { response, name } = await call("wrong content-type", route, { method: "POST", contentType: "text/html", body: "<b>x</b>" });
      const expected = ANALYTICS || !route.path.match(/rum|collect/) ? 415 : 204;
      check(response.status === expected, `${name}: expected ${String(expected)}, got ${String(response.status)}`);
    }
  }

  console.log(`${String(checks)} checks against ${BASE} (analytics ${ANALYTICS ? "on" : "off"})`);
  if (failures.length) {
    console.error(`${String(failures.length)} FAILED:`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log("all assertions pass");
}

main().catch((error: unknown) => {
  console.error(`could not run: ${error instanceof Error ? error.message : String(error)} (is the server up at ${BASE}?)`);
  process.exit(1);
});
