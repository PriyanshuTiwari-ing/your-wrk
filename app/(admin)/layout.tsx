import type { Viewport } from "next";
import type { ReactNode } from "react";
import { RootDocument } from "../_document";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f4ef" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" },
  ],
};

/**
 * The admin area's own root layout: the document and nothing else. No header or footer, no Lenis, no Motion, no
 * site metadata or structured data. See app/_document.tsx.
 */
export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return <RootDocument>{children}</RootDocument>;
}
