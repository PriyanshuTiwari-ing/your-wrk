import { domAnimation } from "motion/react";

/**
 * The Motion feature bundle, loaded on demand by MotionProvider.
 * domAnimation covers animate, variants, exit, hover/tap/focus and whileInView.
 * domMax is only needed for `layout`, `layoutId` and drag, which this app does not use.
 */
export default domAnimation;
