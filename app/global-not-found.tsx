import type { Metadata, Viewport } from "next";
import { site } from "@/data/portfolio";
import { RootDocument } from "./_document";
import { NotFoundContent } from "./_not-found-content";
import { SiteChrome } from "./_site-chrome";

export const metadata: Metadata = {
  title: `Page not found \u2014 ${site.name}`,
  description: "This page does not exist. Go back to the portfolio home page.",
  robots: { index: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f4ef" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" },
  ],
};

/**
 * The 404 for a URL no route matches. It is its own document (Next requires that), so it repeats the root layout's
 * shell and wraps the content in the site chrome here, and not in a root not-found.tsx: a client component
 * referenced from the root would be downloaded by every page, the admin area's included.
 */
export default function GlobalNotFound() {
  return (
    <RootDocument>
      <SiteChrome>
        <NotFoundContent />
      </SiteChrome>
    </RootDocument>
  );
}
