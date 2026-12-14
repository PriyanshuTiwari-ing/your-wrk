import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * docs/backend/DEPLOY.md is the record of everything configured outside the code. It must not drift from the code
 * (a variable added without a row), must hold names and never secrets, and its boxes must be unambiguous: ticked,
 * open, or N/A with a reason. The two numbers it quotes are checked against a real database in
 * tests/integration/deploy-claims.test.ts.
 */

const root = path.join(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const doc = read("docs/backend/DEPLOY.md");
const lines = doc.split("\n");

const envExample = [...read(".env.example").matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1] ?? "");
const serverKeys = [...read("env.ts").matchAll(/process\.env\["([A-Z0-9_]+)"\]/g)].map((m) => m[1] ?? "");
const clientKeys = [...read("env.client.ts").matchAll(/read\(process\.env\.([A-Z0-9_]+)\)/g)].map((m) => m[1] ?? "");
const allKeys = [...new Set([...envExample, ...serverKeys, ...clientKeys])].sort();

describe("DEPLOY.md variable table", () => {
  it("reads the variables from the three sources (guards the test itself)", () => {
    expect(serverKeys.length).toBeGreaterThan(20);
    expect(clientKeys).toEqual(["NEXT_PUBLIC_TURNSTILE_SITE_KEY", "NEXT_PUBLIC_APP_URL"]);
    expect(envExample).toContain("DATABASE_URL_MIGRATE");
  });

  it.each(allKeys)("has a row for %s with a value for each of Production, Preview and Development", (key) => {
    const row = lines.find((line) => line.startsWith(`| \`${key}\` |`));
    expect(row, `${key} is missing from the table in section 1`).toBeDefined();
    const cells = (row ?? "").split("|").slice(1, -1).map((cell) => cell.trim());
    expect(cells).toHaveLength(5); // name, kind, production, preview, development
    for (const cell of cells) expect(cell.length).toBeGreaterThan(0);
  });

  it("says plainly that the owner URL is not set in Vercel", () => {
    const row = lines.find((line) => line.startsWith("| `DATABASE_URL_MIGRATE` |")) ?? "";
    expect(row).toMatch(/not set in Vercel/);
  });
});

describe("DEPLOY.md holds no secrets", () => {
  it.each([
    ["Resend API key", /\bre_[A-Za-z0-9_]{16,}/],
    ["webhook signing secret", /\bwhsec_[A-Za-z0-9+/=_]{16,}/],
    ["connection string with a password", /postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@]{3,}@/],
    ["long hex secret", /\b[0-9a-f]{32,}\b/i],
    ["AWS or R2 access key id", /\b(?:AKIA|ASIA)[A-Z0-9]{12,}\b/],
    ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ["bearer token", /Bearer\s+(?!<|\$|…)[A-Za-z0-9._-]{16,}/],
    ["Turnstile live secret", /\b0x4[A-Za-z0-9_-]{20,}/],
  ])("has no %s", (_name, pattern) => {
    expect(doc).not.toMatch(pattern);
  });
});

describe("DEPLOY.md checklist", () => {
  const boxes = lines.filter((line) => /^- \[/.test(line));

  it("uses only `- [ ]` and `- [x]` for boxes", () => {
    expect(boxes.length).toBeGreaterThan(30);
    for (const line of boxes) expect(line).toMatch(/^- \[( |x)\] \S/);
  });

  it("gives every N/A a reason", () => {
    const na = lines.filter((line) => /^- N\/A/.test(line));
    expect(na.length).toBeGreaterThan(0);
    for (const line of na) expect(line).toMatch(/^- N\/A — .{25,}/);
  });

  it("never ticks a box that is BLOCKED", () => {
    const blocked = boxes.filter((line) => line.includes("BLOCKED"));
    expect(blocked.length).toBeGreaterThan(0);
    for (const line of blocked) expect(line).toMatch(/^- \[ \]/);
  });

  it("ticks only boxes that name their evidence", () => {
    for (const line of boxes.filter((l) => l.startsWith("- [x]"))) {
      expect(line, "a ticked box must cite a file, a command or a test").toMatch(/`[^`]+`/);
    }
  });

  it("cites only files that exist", () => {
    const cited = new Set([...doc.matchAll(/`((?:[\w.-]+\/)*[\w.-]+\.(?:ts|tsx|json|mjs|md|yml))`/g)].map((m) => m[1] ?? ""));
    expect(cited.size).toBeGreaterThan(10);
    for (const file of cited) {
      const found = [file, `docs/backend/${file}`, `docs/upgrade/${file}`, `.github/workflows/${file}`].some((candidate) => existsSync(path.join(root, candidate)));
      expect(found, `${file} is cited but does not exist`).toBe(true);
    }
  });

  it("states the same cron as vercel.json", () => {
    const { crons } = JSON.parse(read("vercel.json")) as { crons: { path: string; schedule: string }[] };
    expect(crons).toHaveLength(1);
    expect(doc).toContain(`\`${crons[0]?.path}\``);
    expect(doc).toContain(`\`${crons[0]?.schedule}\``);
  });
});
