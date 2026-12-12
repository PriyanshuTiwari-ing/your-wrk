"use client"; // pointer events, matchMedia, getBoundingClientRect

import * as m from "motion/react-m";
import { useMotionValue, useReducedMotion, useSpring } from "motion/react";
import type { PointerEvent, ReactNode } from "react";
import { MAGNETIC_MAX, MAGNETIC_SPRING, pressTransition } from "@/lib/motion";
import { cn } from "@/lib/utils";

type MagneticButtonProps = {
  href: string;
  children: ReactNode;
  className?: string;
};

const FINE_POINTER = "(hover: hover) and (pointer: fine)";

/**
 * Primary accent CTA. Pulls at most 6px toward a fine pointer; never on touch
 * and never with reduced motion. Press feedback is scale(0.97) over 120ms.
 */
export function MagneticButton({ href, children, className }: MagneticButtonProps) {
  const reduced = useReducedMotion();
  const x = useSpring(useMotionValue(0), MAGNETIC_SPRING);
  const y = useSpring(useMotionValue(0), MAGNETIC_SPRING);

  function onMove(event: PointerEvent<HTMLAnchorElement>) {
    if (reduced || event.pointerType !== "mouse" || !window.matchMedia(FINE_POINTER).matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const dy = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    x.set(Math.max(-1, Math.min(1, dx)) * MAGNETIC_MAX);
    y.set(Math.max(-1, Math.min(1, dy)) * MAGNETIC_MAX);
  }

  function reset() {
    x.set(0);
    y.set(0);
  }

  return (
    <m.a
      href={href}
      style={{ x, y }}
      whileTap={{ scale: 0.97 }}
      transition={pressTransition}
      onPointerMove={onMove}
      onPointerLeave={reset}
      className={cn(
        "inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-control bg-accent px-5 text-ui text-accent-ink transition-colors duration-[160ms] ease-editorial hover:bg-accent-hover",
        className,
      )}
    >
      {children}
    </m.a>
  );
}
