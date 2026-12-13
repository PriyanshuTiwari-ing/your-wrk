import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { describe, it } from "node:test";
import { safeAdminNext } from "@/shared/admin-next";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (name === "node_modules" || name === ".next") return [];
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });

describe("safeAdminNext", () => {
  it("accepts paths inside /admin, with their query", () => {
    assert.equal(safeAdminNext("/admin"), "/admin");
    assert.equal(safeAdminNext("/admin/leads"), "/admin/leads");
    assert.equal(safeAdminNext("/admin/leads/42?tab=notes"), "/admin/leads/42?tab=notes");
  });

  it("falls back to /admin for anything else", () => {
    for (const bad of [
      undefined,
      null,
      "",
      "https://evil.example/admin",
      "//evil.example",
      "/\\evil.example",
      "/admin\\..\\x",
      "/administrator",
      "/admin//evil.example",
      "/admin/login",
      "/admin/security/setup?x=1",
      "/work/x",
      "javascript:alert(1)",
      "/admin\n/x",
      `/admin/${"a".repeat(600)}`,
    ]) {
      assert.equal(safeAdminNext(bad), "/admin", String(bad).slice(0, 40));
    }
    assert.equal(safeAdminNext(["/admin/leads", "/x"]), "/admin/leads");
  });
});

describe("admin and public code stay apart", () => {
  const admin = files("app/(admin)");
  const site = [...files("app/(site)"), ...files("components"), "app/_site-chrome.tsx", "app/global-not-found.tsx"];

  it("the admin area imports nothing from components/ or the site chrome", () => {
    for (const file of admin) {
      assert.doesNotMatch(readFileSync(file, "utf8"), /from "@\/components\/|_site-chrome|motion\/react|lenis/, file);
    }
  });

  it("the public site imports nothing from the admin area or the auth client", () => {
    for (const file of site) {
      assert.doesNotMatch(readFileSync(file, "utf8"), /\(admin\)|auth-client|better-auth|@better-auth|qrcode/, file);
    }
  });

  it("the admin root layout is a document and nothing else, and the admin layout is noindex", () => {
    assert.doesNotMatch(readFileSync("app/(admin)/layout.tsx", "utf8"), /SiteChrome|Header|Footer|JsonLd/);
    assert.match(readFileSync("app/(admin)/admin/layout.tsx", "utf8"), /index: false, follow: false/);
  });

  it("next.config sends X-Robots-Tag: noindex for /admin/:path*", () => {
    const config = readFileSync("next.config.ts", "utf8");
    assert.match(config, /source: "\/admin\/:path\*", headers: \[\{ key: "X-Robots-Tag", value: "noindex" \}\]/);
  });
});
