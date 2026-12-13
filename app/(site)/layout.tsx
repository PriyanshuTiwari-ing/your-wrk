import type { Metadata, Viewport } from "next";
import { site } from "@/data/portfolio";
import { RootDocument } from "../_document";
import { SiteChrome } from "../_site-chrome";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: site.title, template: `%s — ${site.name}` },
  description: site.description,
  authors: [{ name: site.name }],
  openGraph: {
    type: "website",
    siteName: site.name,
    title: site.title,
    description: site.description,
    locale: "en_IN",
    // The file route app/opengraph-image.png, named here because this root layout is not the app root.
    images: [{ url: "/opengraph-image.png", width: 1200, height: 630, alt: site.title }],
  },
  twitter: { card: "summary", title: site.title, description: site.description },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f4ef" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" },
  ],
};

/** The public site: the document, plus the header, footer, motion and smooth scrolling. */
export default function SiteRootLayout({ children, drawer }: LayoutProps<"/">) {
  return (
    <RootDocument>
      <SiteChrome drawer={drawer}>{children}</SiteChrome>
    </RootDocument>
  );
}
