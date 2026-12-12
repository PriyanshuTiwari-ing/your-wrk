"use client"; // window load event, dynamic import, usePathname, sendBeacon (via rum.ts)

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

type Rum = typeof import("@/lib/telemetry/rum");

let loading: Promise<Rum> | undefined;

/** Imports rum.ts once, after the window's load event, so none of it competes with the page loading. */
function loadRum(): Promise<Rum> | null {
  // Global Privacy Control: do not even download the telemetry code.
  if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true) return null;
  loading ??= new Promise<Rum>((resolve) => {
    const go = () => { resolve(import("@/lib/telemetry/rum")); };
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
  });
  return loading;
}

/** Renders nothing. Starts Web Vitals once and counts a page view for every pathname. */
export function RumReporter() {
  const pathname = usePathname();
  const tracked = useRef<string | null>(null);

  useEffect(() => {
    void loadRum()?.then((rum) => { rum.startRum(); });
  }, []);

  useEffect(() => {
    if (tracked.current === pathname) return; // Strict Mode runs effects twice in development
    tracked.current = pathname;
    void loadRum()?.then((rum) => { rum.trackPageview(); });
  }, [pathname]);

  return null;
}
