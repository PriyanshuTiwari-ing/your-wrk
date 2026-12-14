import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Supply-chain rules for every GitHub Actions workflow, checked on each pull request: actions are pinned to a full
 * commit SHA, the default token is read-only, no secret is referenced, and `pull_request_target` is never used.
 */

const dir = path.join(import.meta.dirname, "../../.github/workflows");
const workflows = readdirSync(dir)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => ({ name, text: readFileSync(path.join(dir, name), "utf8") }));

/** The text with comments removed, so a rule is not satisfied (or broken) by a comment. */
const code = (text: string) => text.replace(/^\s*#.*$/gm, "").replace(/\s+#.*$/gm, "");

describe.each(workflows)("workflow $name", ({ text }) => {
  const body = code(text);

  it("pins every action to a full 40-character commit SHA", () => {
    const uses = [...body.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map((m) => m[1] ?? "");
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses) {
      if (ref.startsWith("./")) continue; // a local action lives in this repository
      expect(ref, `${ref} is not pinned to a full SHA`).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
    }
  });

  it("declares top-level permissions, and no job asks for more than read except security-events", () => {
    expect(body).toMatch(/^permissions:\s*\n\s+contents:\s*read\s*$/m);
    const grants = [...body.matchAll(/^\s+([a-z-]+):\s*(read|write|none)\s*$/gm)].filter(
      ([, scope]) => !["contents", "security-events"].includes(scope ?? "") && ["id-token", "pull-requests", "packages", "actions", "checks", "statuses", "deployments", "issues"].includes(scope ?? ""),
    );
    for (const [line] of grants) expect(line, "unexpected permission").toMatch(/:\s*(read|none)\s*$/);
    expect(body).not.toMatch(/contents:\s*write/);
  });

  it("references no secret and does not use pull_request_target", () => {
    expect(body).not.toMatch(/\$\{\{\s*secrets\./);
    expect(body).not.toMatch(/pull_request_target/);
  });

  it("does not persist the checkout credentials", () => {
    const checkouts = (body.match(/uses:\s*actions\/checkout@/g) ?? []).length;
    const safe = (body.match(/persist-credentials:\s*false/g) ?? []).length;
    expect(safe).toBeGreaterThanOrEqual(checkouts);
  });
});

describe("backend workflow", () => {
  const backend = code(readFileSync(path.join(dir, "backend.yml"), "utf8"));

  it("runs on pull_request", () => {
    expect(backend).toMatch(/^on:\s*pull_request\s*$/m);
  });

  it("runs the integration tests with a JUnit report and uploads it on failure", () => {
    expect(backend).toMatch(/npm run test:int/);
    expect(backend).toMatch(/--reporter=junit/);
    expect(backend).toMatch(/if:\s*failure\(\)/);
    expect(backend).toMatch(/actions\/upload-artifact@/);
  });

  it("does not repeat what quality.yml already runs", () => {
    for (const step of [/npx tsc/, /npm run lint/, /npm run test:unit/, /npm audit/, /npm run build/]) {
      expect(backend).not.toMatch(step);
    }
  });
});
