"use client"; // IntersectionObserver via whileInView, matchMedia for reduced motion

import * as m from "motion/react-m";
import { useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { DURATION, EDITORIAL_EASE, heroContainer, heroItem, sectionReveal } from "@/lib/motion";

type RevealProps = { children: ReactNode; className?: string };

/** Below-the-fold group entrance. Applied to groups, never to single sentences. */
export function Reveal({ children, className }: RevealProps) {
  const reduced = useReducedMotion();
  return (
    <m.div
      className={className}
      variants={sectionReveal}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.15 }}
      transition={reduced ? { duration: 0.18, ease: EDITORIAL_EASE } : undefined}
    >
      {children}
    </m.div>
  );
}

/** Hero: one calm staggered reveal on mount. */
export function HeroStagger({ children, className }: RevealProps) {
  return (
    <m.div className={className} variants={heroContainer} initial="hidden" animate="visible">
      {children}
    </m.div>
  );
}

export function HeroItem({ children, className }: RevealProps) {
  const reduced = useReducedMotion();
  return (
    <m.div
      className={className}
      variants={heroItem}
      transition={reduced ? { duration: 0.18, ease: EDITORIAL_EASE } : { duration: DURATION.hero }}
    >
      {children}
    </m.div>
  );
}
