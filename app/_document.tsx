import type { ReactNode } from "react";
import { ThemeProvider } from "@/components/islands/ThemeProvider";
import { inter, jakarta, jetbrains } from "./_fonts";
import "./globals.css";

/**
 * The HTML document shared by every root layout: fonts, theme and the global styles. The public site
 * (app/(site)/layout.tsx), the admin area (app/(admin)/layout.tsx) and the 404 (app/global-not-found.tsx) each
 * wrap it differently. They are separate root layouts on purpose: the admin area must not download the public
 * site's header, footer, Lenis or Motion.
 */
export function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${jakarta.variable} ${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-dvh font-sans">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
