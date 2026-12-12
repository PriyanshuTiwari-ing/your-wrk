#!/usr/bin/env node
/**
 * Asserts the security response headers on a URL.
 *
 *   npm run check:headers -- http://localhost:3000
 *
 * Exit codes: 0 all checks pass, 1 at least one check failed, 2 usage or
 * network error (nothing was checked).
 */

const url = process.argv[2];
if (!url) {
  console.error("usage: node scripts/check-headers.mjs <url>");
  process.exit(2);
}

let response;
try {
  response = await fetch(url);
  await response.body?.cancel();
} catch (error) {
  const reason = error instanceof Error ? (error.cause?.message ?? error.message) : String(error);
  console.error(`could not fetch ${url}: ${reason}`);
  process.exit(2);
}

const header = (name) => response.headers.get(name);

/** Parses one CSP policy into a Map of directive -> lower-cased values. The first occurrence of a directive wins. */
function parsePolicy(policy) {
  const directives = new Map();
  for (const part of policy.split(";")) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (!name) continue;
    const key = name.toLowerCase();
    if (!directives.has(key)) directives.set(key, values.map((value) => value.toLowerCase()));
  }
  return directives;
}

// Enforced and report-only headers are both checked; a directive counts if any policy has it.
const policies = ["content-security-policy", "content-security-policy-report-only"]
  .flatMap((name) => (header(name) ?? "").split(","))
  .map((policy) => policy.trim())
  .filter(Boolean)
  .map(parsePolicy);

const anyPolicyHas = (directive, token) => policies.some((policy) => policy.get(directive)?.includes(token));
// script-src falls back to default-src when absent.
const scriptSources = (policy) => policy.get("script-src") ?? policy.get("default-src") ?? [];

const hsts = header("strict-transport-security");
const hstsAge = /max-age=(\d+)/i.exec(hsts ?? "")?.[1];
const permissions = header("permissions-policy") ?? "";
const coop = header("cross-origin-opener-policy");
const nosniff = header("x-content-type-options");
const referrer = header("referrer-policy");
const poweredBy = header("x-powered-by");

const checks = [
  {
    name: "HSTS max-age has at least 8 digits",
    ok: hstsAge !== undefined && String(Number(hstsAge)).length >= 8,
    found: hsts ?? "(missing)",
  },
  { name: "X-Content-Type-Options is nosniff", ok: nosniff?.trim().toLowerCase() === "nosniff", found: nosniff ?? "(missing)" },
  { name: "Referrer-Policy is present", ok: Boolean(referrer?.trim()), found: referrer ?? "(missing)" },
  { name: "COOP is same-origin", ok: coop?.trim().toLowerCase() === "same-origin", found: coop ?? "(missing)" },
  {
    name: "Permissions-Policy has camera=()",
    ok: /(^|,)\s*camera=\(\s*\)/i.test(permissions),
    found: permissions || "(missing)",
  },
  {
    name: "CSP (enforced or report-only) has object-src 'none'",
    ok: anyPolicyHas("object-src", "'none'"),
    found: policies.length ? "directive missing or not 'none'" : "(no CSP header)",
  },
  {
    name: "CSP (enforced or report-only) has frame-ancestors 'none'",
    ok: anyPolicyHas("frame-ancestors", "'none'"),
    found: policies.length ? "directive missing or not 'none'" : "(no CSP header)",
  },
  {
    name: "script-src has no 'unsafe-eval'",
    ok: policies.every((policy) => !scriptSources(policy).includes("'unsafe-eval'")),
    found: "'unsafe-eval' present",
  },
  { name: "X-Powered-By is absent", ok: poweredBy === null, found: poweredBy ?? "" },
];

console.log(`${response.url} -> ${response.status}`);
for (const check of checks) {
  console.log(`${check.ok ? "PASS" : "FAIL"}  ${check.name}${check.ok ? "" : `  [${check.found}]`}`);
}

const failed = checks.filter((check) => !check.ok);
console.log(failed.length ? `\n${failed.length} of ${checks.length} checks failed` : `\nall ${checks.length} checks passed`);
process.exit(failed.length ? 1 : 0);
