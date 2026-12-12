import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/* Teach tailwind-merge the custom type scale, so `text-display` is read as a
   font size (not a colour) and never strips a sibling `text-ink`. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["display", "h2", "h3", "lead", "body", "ui", "meta"],
      color: [
        "canvas",
        "subtle",
        "elevated",
        "hairline",
        "strong",
        "ink",
        "muted",
        "accent",
        "accent-hover",
        "accent-ink",
        "ok",
        "scrim",
      ],
      radius: ["control", "panel", "sheet"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Outer page container: 1344px max, 20 / 32 / 48px side margins. */
export const CONTAINER = "mx-auto w-full max-w-[84rem] px-5 sm:px-8 lg:px-12";

/** Asymmetric 12-column grid primitive. */
export const GRID = "grid grid-cols-1 gap-6 lg:grid-cols-12";

/** Two-digit editorial index: 1 → "01". */
export function pad(index: number) {
  return String(index).padStart(2, "0");
}
