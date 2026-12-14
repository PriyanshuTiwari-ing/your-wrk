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
const fontFaces = [
  { family: "jakarta", weight: "400 600", file: new URL("./fonts/plus-jakarta-sans.latin.woff2", import.meta.url) },
  { family: "inter", weight: "400 600", file: new URL("./fonts/inter.latin.woff2", import.meta.url) },
  { family: "jetbrains", weight: "400", file: new URL("./fonts/jetbrains-mono.latin.woff2", import.meta.url) },
];

// The 404 is its own document and next/font emits no preload for it, so its faces arrived after first paint and
// reflowed the nav and footer text. Preloading next/font's own file is not possible (its URL is not exposed), so the
// 404 preloads these copies and declares the same families over them, which later rules of equal descriptors win.
const fontCss = fontFaces
  .map(
    ({ family, weight, file }) =>
      `@font-face{font-family:${family};src:url(${file.href})format("woff2");font-display:swap;font-weight:${weight};font-style:normal}`,
  )
  .join("");

export default function GlobalNotFound() {
  return (
    <RootDocument>
      {fontFaces.map(({ file }) => (
        <link key={file.href} rel="preload" as="font" type="font/woff2" href={file.href} crossOrigin="anonymous" />
      ))}
      <style>{fontCss}</style>
      <SiteChrome>
        <NotFoundContent />
      </SiteChrome>
    </RootDocument>
  );
}
