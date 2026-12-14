import type { ReactNode } from "react";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { MotionProvider } from "@/components/islands/MotionProvider";
import { RumReporter } from "@/components/islands/RumReporter";
import { SmoothScroll } from "@/components/islands/SmoothScroll";
import { JsonLd } from "@/components/seo/json-ld";
import { env } from "@/env";
import { siteGraph } from "@/lib/seo/schema";

/**
 * Everything that makes a public page look like the site: structured data, motion and smooth scrolling, the skip
 * link, header, footer and the case-study drawer. It lives in the (site) layout and in not-found.tsx, and nowhere
 * else, so the admin area never loads Lenis, Motion or any of this.
 */
export function SiteChrome({ children, drawer }: { children: ReactNode; drawer?: ReactNode }) {
  return (
    <>
      <JsonLd data={siteGraph()} />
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
    </>
  );
}
