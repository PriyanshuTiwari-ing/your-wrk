"use client"; // Lenis scrollTo and window.scrollTo

import { useLenis } from "lenis/react";
import { ArrowUp } from "lucide-react";

export function ScrollToTopButton() {
  const lenis = useLenis();

  function toTop() {
    if (lenis) lenis.scrollTo(0);
    else window.scrollTo({ top: 0 });
  }

  return (
    <button
      type="button"
      onClick={toTop}
      className="group inline-flex min-h-11 select-none items-center gap-2 rounded-control text-ui text-muted transition-colors duration-[160ms] ease-editorial hover:text-ink active:scale-[0.97]"
    >
      Back to top
      <ArrowUp className="size-4" strokeWidth={1.5} aria-hidden="true" />
    </button>
  );
}
