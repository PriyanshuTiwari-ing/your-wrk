"use client"; // Motion runtime context (matchMedia for prefers-reduced-motion)

import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import type { ReactNode } from "react";
import { EDITORIAL_EASE } from "@/lib/motion";

/**
 * Leaf components use `m.*` so only the DOM animation feature bundle ships.
 * `reducedMotion="user"` drops transform motion and keeps opacity fades.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user" transition={{ ease: EDITORIAL_EASE }}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
