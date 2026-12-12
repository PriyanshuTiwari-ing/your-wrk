"use client"; // Motion runtime context (matchMedia for prefers-reduced-motion)

import { LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import features from "./motion-features";
import { EDITORIAL_EASE } from "@/lib/motion";

/**
 * Leaf components use `m.*` (from motion/react-m) so only this feature bundle
 * ever ships. `reducedMotion="user"` drops transform motion and keeps opacity fades.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion="user" transition={{ ease: EDITORIAL_EASE }}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
