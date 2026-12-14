import localFont from "next/font/local";

/**
 * Self-hosted, Latin-only variable fonts (see app/fonts/README.md for how they
 * are built). Weight ranges are exactly the design system's: 400, 500, 600.
 * `display: "swap"` with `adjustFontFallback: "Arial"`. Measured late-font CLS
 * is at most 0.007 (target < 0.1), and `optional` was rejected: a route with no
 * font preload (the 404) would stay in the fallback face for the whole view.
 */
export const jakarta = localFont({
  src: "./fonts/plus-jakarta-sans.latin.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-jakarta",
});

export const inter = localFont({
  src: "./fonts/inter.latin.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-inter",
});

export const jetbrains = localFont({
  src: "./fonts/jetbrains-mono.latin.woff2",
  weight: "400",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-jetbrains",
});
