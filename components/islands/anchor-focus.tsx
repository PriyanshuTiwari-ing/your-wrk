"use client"; // document click listener, Lenis scrollTo, element.focus, history.pushState

import type Lenis from "lenis";
import { useLenis } from "lenis/react";
import { useEffect } from "react";

/** Sticky header height in px, from `--header-h-px` in globals.css. */
function headerHeightPx(): number {
  const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h-px"));
  return Number.isFinite(value) ? value : 0;
}

/**
 * Scrolls to `target`, then moves keyboard and screen-reader focus to it.
 * Focus waits for the scroll to finish so it never fights the smooth scroll;
 * without Lenis (reduced motion) it is immediate. The history entry is added
 * at the click, as before: if it waited for the end of a long glide, Back
 * pressed mid-scroll would leave the page, and an interrupted scroll would
 * never record the hash.
 */
export function goToAnchor(lenis: Lenis | undefined, target: HTMLElement): void {
  if (location.hash !== `#${target.id}`) history.pushState(null, "", `#${target.id}`);

  const done = () => {
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  };

  if (lenis) {
    // Lenis already honours the target's scroll-margin-top and the page's
    // scroll-padding-top (globals.css gives [id] header + 1rem), so only add the
    // part of the header that those lack.
    const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    lenis.scrollTo(target, { offset: -Math.max(0, headerHeightPx() - margin - padding), onComplete: done });
  } else {
    target.scrollIntoView(); // honours scroll-margin-top, so it clears the header
    done();
  }
}

/** Renders nothing. Gives every in-page `#id` link scroll, focus and history. */
export function AnchorFocus() {
  const lenis = useLenis();

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;

      const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;

      let id: string;
      try {
        id = decodeURIComponent((link.getAttribute("href") ?? "").slice(1));
      } catch {
        return; // malformed escape: leave it to the browser
      }
      const target = id ? document.getElementById(id) : null;
      if (!target) return; // "#" or an unknown id: native behaviour

      event.preventDefault();
      goToAnchor(lenis, target);
    }

    document.addEventListener("click", onClick);
    return () => { document.removeEventListener("click", onClick); };
  }, [lenis]);

  return null;
}
