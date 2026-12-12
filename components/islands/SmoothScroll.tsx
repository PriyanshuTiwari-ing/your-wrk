"use client"; // requestAnimationFrame via Motion frame loop, Lenis on window scroll

import { ReactLenis, type LenisRef } from "lenis/react";
import { cancelFrame, frame, useReducedMotion, type FrameData } from "motion/react";
import { useEffect, useRef } from "react";

/**
 * One RAF for everything: Lenis is stepped from Motion's `setup` phase, which
 * runs before Motion reads scroll-linked values, so there is no 1-frame lag.
 * Not mounted at all under prefers-reduced-motion: scrolling stays native.
 */
export function SmoothScroll() {
  const reduced = useReducedMotion();
  const lenisRef = useRef<LenisRef>(null);

  useEffect(() => {
    if (reduced) return;

    function update({ timestamp }: FrameData) {
      lenisRef.current?.lenis?.raf(timestamp);
    }

    frame.setup(update, true);
    return () => cancelFrame(update);
  }, [reduced]);

  if (reduced) return null;

  return (
    <ReactLenis
      root
      ref={lenisRef}
      options={{
        autoRaf: false,
        lerp: 0.085,
        smoothWheel: true,
        syncTouch: false, // keep native iOS momentum
        anchors: true,
      }}
    />
  );
}
