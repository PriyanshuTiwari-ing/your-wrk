"use client"; // IntersectionObserver via whileInView, matchMedia for reduced motion

import * as m from "motion/react-m";
import { useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { EDITORIAL_EASE, sectionReveal } from "@/lib/motion";

type RevealProps = { children: ReactNode; className?: string | undefined };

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
      {...(reduced ? { transition: { duration: 0.18, ease: EDITORIAL_EASE } } : {})}
    >
      {children}
    </m.div>
  );
}
