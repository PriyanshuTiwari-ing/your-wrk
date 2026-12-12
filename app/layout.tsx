import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { MotionProvider } from "@/components/islands/MotionProvider";
import { JsonLd } from "@/components/seo/json-ld";
import { RumReporter } from "@/components/islands/RumReporter";
import { SmoothScroll } from "@/components/islands/SmoothScroll";
import { ThemeProvider } from "@/components/islands/ThemeProvider";
import { site } from "@/data/portfolio";
import { siteGraph } from "@/lib/seo/schema";
import { env } from "@/env";
import "./globals.css";

/**
 * Self-hosted, Latin-only variable fonts (see app/fonts/README.md for how they
 * are built). Weight ranges are exactly the design system's: 400, 500, 600.
 * `display: "swap"` with `adjustFontFallback: "Arial"`. Measured late-font CLS
 * is at most 0.007 (target < 0.1), and `optional` was rejected: a route with no
 * font preload (the 404) would stay in the fallback face for the whole view.
 */
const jakarta = localFont({
  src: "./fonts/plus-jakarta-sans.latin.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-jakarta",
});

const inter = localFont({
  src: "./fonts/inter.latin.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-inter",
});

const jetbrains = localFont({
  src: "./fonts/jetbrains-mono.latin.woff2",
  weight: "400",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-jetbrains",
});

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
  },
  twitter: { card: "summary", title: site.title, description: site.description },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f4ef" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" },
  ],
};

export default function RootLayout({ children, drawer }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${jakarta.variable} ${inter.variable} ${jetbrains.variable}`}
    >
      <body className="min-h-dvh font-sans">
        <JsonLd data={siteGraph()} />
        <ThemeProvider>
          <MotionProvider>
            <SmoothScroll>
              <a
                href="#main"
                className="text-ui fixed left-4 top-4 z-[60] -translate-y-20 rounded-control bg-accent px-4 py-3 text-accent-ink focus:translate-y-0"
              >
                Skip to content
              </a>
              <div id="app-root" className="flex min-h-dvh flex-col">
                <Header />
                <main id="main" tabIndex={-1} className="flex-1">
                  {children}
                  {env.ANALYTICS_ENABLED === "1" ? <RumReporter /> : null}
                </main>
                <Footer />
              </div>
              {drawer}
            </SmoothScroll>
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
