import type { Transition, Variants } from "motion/react";

/** Quintic deceleration. No overshoot. Used for every motion in the site. */
export const EDITORIAL_EASE = [0.22, 1, 0.36, 1] as const;

export const DURATION = {
  hero: 0.58,
  section: 0.52,
  drawerIn: 0.46,
  drawerOut: 0.3,
  scrim: 0.2,
  preview: 0.2,
} as const;

/** Hero: one calm staggered reveal on mount (max 4 children). */
export const heroContainer: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

export const heroItem: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: DURATION.hero, ease: EDITORIAL_EASE },
  },
};

/** Below-the-fold section groups. */
export const sectionReveal: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: DURATION.section, ease: EDITORIAL_EASE },
  },
};

/** Slide-over drawer: enters in 460ms, exits ~35% faster. */
export const drawerPanel: Variants = {
  hidden: { x: "100%" },
  visible: {
    x: "0%",
    transition: { duration: DURATION.drawerIn, ease: EDITORIAL_EASE },
  },
  exit: {
    x: "100%",
    transition: { duration: DURATION.drawerOut, ease: EDITORIAL_EASE },
  },
};

export const drawerScrim: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DURATION.scrim, ease: EDITORIAL_EASE } },
  exit: { opacity: 0, transition: { duration: DURATION.scrim, ease: EDITORIAL_EASE } },
};

/** Popovers/previews: never from scale(0). */
export const previewPop: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: DURATION.preview, ease: EDITORIAL_EASE },
  },
  exit: { opacity: 0, scale: 0.96, transition: { duration: 0.12, ease: EDITORIAL_EASE } },
};

export const pressTransition: Transition = { duration: 0.12, ease: EDITORIAL_EASE };

/** Magnetic CTA spring (≤ 6px pull). */
export const MAGNETIC_SPRING = { stiffness: 260, damping: 24, mass: 0.4 } as const;
export const MAGNETIC_MAX = 6;
