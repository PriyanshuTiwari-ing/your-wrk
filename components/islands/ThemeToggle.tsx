"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  // False on the server and during hydration, true afterwards.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  const isDark = resolvedTheme === "dark";
  const label = !mounted ? "Switch colour theme" : isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => { setTheme(isDark ? "light" : "dark"); }}
      className="inline-flex size-11 select-none items-center justify-center rounded-control text-ink transition-colors duration-[160ms] ease-editorial active:scale-[0.97] hover:text-accent"
    >
      {/* Icons swap through CSS, so server and client markup are identical. */}
      <Moon className="size-[18px] dark:hidden" strokeWidth={1.5} aria-hidden="true" />
      <Sun className="hidden size-[18px] dark:block" strokeWidth={1.5} aria-hidden="true" />
    </button>
  );
}
