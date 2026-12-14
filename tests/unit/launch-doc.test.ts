import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * docs/backend/LAUNCH.md is a runbook for production, so it must be unambiguous about who may do what, must never
 * contain a result nobody produced, and must cite things that exist.
 */

const root = path.join(import.meta.dirname, "../..");
const doc = readFileSync(path.join(root, "docs/backend/LAUNCH.md"), "utf8");
const sections = doc.split(/^## /m).slice(1);
const step = (n: number) => sections.find((s) => s.startsWith(`${n}. `)) ?? "";

describe("LAUNCH.md structure", () => {
  it("has the nine steps, in order", () => {
    const heads = sections.map((s) => s.split("\n")[0]).filter((h) => /^[1-9]\. /.test(h ?? ""));
    expect(heads).toEqual([
      "1. Freeze",
      "2. Snapshot",
      "3. Migrate",
      "4. Seed content",
      "5. Deploy",
      "6. Smoke tests against production",
      "7. Watch for 30 minutes",
      "8. Rollback",
      "9. Clean up after 7 stable days",
    ]);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9])("step %i says what is touched and requires an explicit go", (n) => {
    const body = step(n);
    expect(body).toMatch(/\*\*Go required/);
    expect(body).toMatch(/\bgo \d|`go [0-9a-z]+`/);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9])("step %i has a record table to fill in", (n) => {
    expect(step(n)).toMatch(/\| (Time|Window) \(UTC\)/);
  });

  it("defines the go protocol: only an explicit `go <step>` runs anything", () => {
    expect(doc).toMatch(/Production is touched only on your explicit word/);
    expect(doc).toMatch(/Nothing runs on `ok`/);
  });

  it("states that it has not been executed, and lists blockers", () => {
    expect(doc).toMatch(/\*\*Status: NOT EXECUTED\.\*\*/);
    for (const id of ["B1", "B2", "B3", "B4", "B5", "B6", "B7"]) expect(doc).toContain(`| ${id} |`);
  });

  it("does not claim results: every record cell is still a dash until a human fills it", () => {
    const record = sections.filter((s) => /^[1-9]\. /.test(s)).flatMap((s) => s.split("\n").filter((l) => /^\| — /.test(l)));
    expect(record).toHaveLength(8); // steps 1 to 5 and 7 to 9; step 6 records in its smoke-test table
    for (const row of record) expect(row.split("|").slice(1, -1).every((c) => c.trim() === "—")).toBe(true);

    const smoke = step(6).split("\n").filter((l) => /^\| S\d+b? \|/.test(l));
    expect(smoke).toHaveLength(12);
    for (const row of smoke) {
      const cells = row.split("|").slice(1, -1).map((c) => c.trim());
      expect(["—", "N/A"], row).toContain(cells[3]); // result
      expect(cells[4], row).toBe("—"); // time
    }
  });
});

describe("LAUNCH.md claims", () => {
  it("quotes the migration and policy numbers DEPLOY.md and the database agree on", () => {
    const deploy = readFileSync(path.join(root, "docs/backend/DEPLOY.md"), "utf8");
    expect(doc).toContain("ok, 7 migrations applied and unchanged");
    expect(deploy).toContain("ok, 7 migrations applied and unchanged");
    expect(doc).toMatch(/expect 35/);
    expect(deploy).toMatch(/returns \*\*35\*\*/);
  });

  it("lists exactly the compatibility re-exports that exist in lib/", () => {
    const listed = [...(doc.match(/`lib\/[\w/.-]+\.ts`/g) ?? [])].map((m) => m.slice(1, -1));
    const real = ["lib/contact/schema.ts", "lib/contact/send.ts", "lib/redis.ts", "lib/security/client-key.ts", "lib/security/rate-limit.ts", "lib/security/request.ts", "lib/telemetry/collect.ts", "lib/telemetry/salt.ts", "lib/telemetry/server-timing.ts"];
    expect([...new Set(listed)].sort()).toEqual(real);
    for (const file of real) {
      expect(existsSync(path.join(root, file)), file).toBe(true);
      expect(readFileSync(path.join(root, file), "utf8").trim()).toMatch(/^export \* from "@\/server\//);
    }
  });

  it("says a file is missing only while it is missing (so the doc is updated when it appears)", () => {
    const missingByDesign = ["docker-compose.test.yml", "scripts/api-smoke.ts", "tests/e2e"];
    for (const file of missingByDesign) {
      expect(existsSync(path.join(root, file)), `${file} now exists: update "Gates that cannot run yet" in LAUNCH.md`).toBe(false);
    }
    expect(doc).toContain("There is no `test:e2e` script");
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts["test:e2e"]).toBeUndefined();
  });

  it("cites only files that exist (except those it says are missing)", () => {
    const cited = new Set([...doc.matchAll(/`((?:[\w.-]+\/)*[\w.-]+\.(?:ts|tsx|json|mjs|md|yml))`/g)].map((m) => m[1] ?? ""));
    for (const file of cited) {
      if (/^(2026|launch)/.test(file) || file === "docker-compose.test.yml") continue;
      const found = [file, `docs/backend/${file}`, `.github/workflows/${file}`].some((c) => existsSync(path.join(root, c)));
      expect(found, `${file} is cited but does not exist`).toBe(true);
    }
  });

  it("holds no secret-looking value", () => {
    expect(doc).not.toMatch(/\bre_[A-Za-z0-9_]{16,}/);
    expect(doc).not.toMatch(/\bwhsec_[A-Za-z0-9+/=_]{16,}/);
    expect(doc).not.toMatch(/postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@]{3,}@/);
    expect(doc).not.toMatch(/\b[0-9a-f]{32,}\b/i);
  });
});
