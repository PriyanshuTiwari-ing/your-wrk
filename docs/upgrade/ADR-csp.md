# ADR: Content-Security-Policy for static pages

Status: **Proposed, not decided.** Nothing in code depends on the outcome. The policy stays report-only (`Content-Security-Policy-Report-Only`) until this is decided.

## Context

Phase 1 ships `script-src 'self'` in report-only mode, with no nonces so that routes stay static (Cache Components, `○` in the build output). Script integrity for external files comes from `experimental.sri`. SRI does not cover inline scripts.

## What the report-only data shows

There is **no field data**: the site is not deployed, so `/api/csp-report` has received nothing from real visitors. The numbers below are from the production build in headless Chromium (console messages and the served HTML), so they describe this build only.

| | Home | Case page | 404 |
|---|---|---|---|
| Inline scripts violating `script-src 'self'` | 26 | 21 to 22 | 16 |
| of which Next.js flight data (`self.__next_f.push`) | 24 | 21 to 22 | 14 |
| of which theme initialiser (next-themes) | 1 | 1 | 1 |
| of which Turbopack chunk registration | 1 | 1 | 1 |
| Inline style violations (`style-src`) | 1 | 1 | 1 |
| Trusted Types violations | 0 | 0 | 0 |

Across the five routes there are **71 distinct inline-script hashes**; only 3 appear on every route and 56 on a single route. The flight scripts carry page content, so their hashes change whenever content or the build changes. The source of the single inline style violation was not identified.

Consequence: **enforcing the current policy would break the site** (no hydration data, no theme initialiser). The 4.6 test "no CSP or Trusted Types console messages" fails on every route for the same reason; it is parked in a stash on `upgrade/4-gpu-a11y`.

## Options

| | What | Cost | Security |
|---|---|---|---|
| **A. Build-time hashes** | Hash every inline script after `next build`, emit per-route `script-src 'sha256-…'` headers | A post-build step and per-route headers from the host; hashes change every build; unknown whether the host can apply per-route headers | Strong: inline code is allowed only if it is exactly what the build produced |
| **B. Per-request nonce** | `proxy.ts` sets a nonce and Next stamps it on its scripts | Every page becomes dynamic: loses static shells and CDN caching, and invalidates the Phase 2 measurements (LCP, CLS) | Strong |
| **C. `'unsafe-inline'` in `script-src`** | One-line change | None | Weak: inline script injection is no longer blocked. The other directives still apply (`object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, `form-action`, `connect-src 'self'`, `default-src 'self'`) |
| **D. Stay report-only** | No change | None; the 4.6 CSP test stays `fixme` or parked | None from CSP; the other security headers still apply |

## Facts that bear on the choice

- No user-generated content, no third-party scripts, no `dangerouslySetInnerHTML` outside the JSON-LD component (enforced by lint since `chore/hardening`), and the JSON-LD escapes `<`. The injection surface is small today.
- SRI already protects external scripts against tampering in transit or at the CDN.
- Trusted Types (report-only) is clean.

## Recommendation (an input, not the decision)

D now; A if CSP enforcement is wanted and the host can serve per-route headers. B conflicts with the static-first architecture. C is acceptable only as a conscious trade-off, with this ADR recording it.

## Decision

_Pending. Record the chosen option, the date and who decided._

## Follow-up once decided

- Update `lib/security/csp.ts`, `next.config.ts` and `docs/upgrade/INVENTORY.md`.
- Restore the 4.6 CSP test so it passes on every route (it is in `git stash list` on `upgrade/4-gpu-a11y`, and quoted below because a stash is easy to lose).
- Flip `CSP_ENFORCE=1` only after a clean report-only period with real traffic.

## Appendix: the parked test (append to `tests/quality.spec.ts`)

```ts
/** The report-only CSP and Trusted Types must stay quiet: any violation shows up as a console message. */
test.describe("content security policy", () => {
  for (const route of routes) {
    test(`no CSP or Trusted Types console messages: ${route.name}`, async ({ page }) => {
      const messages: string[] = [];
      page.on("console", (message) => messages.push(message.text()));
      page.on("pageerror", (error) => messages.push(error.message));

      await page.goto(route.path, { waitUntil: "networkidle" });
      await page.mouse.wheel(0, 4000);
      await page.waitForTimeout(1000);

      expect(messages.filter((text) => /Content Security Policy|Trusted Type/i.test(text))).toEqual([]);
    });
  }
});
```
