"use client"; // document keydown, focus, inert and scroll lock

import { useLenis } from "lenis/react";
import { X } from "lucide-react";
import * as m from "motion/react-m";
import { AnimatePresence, useReducedMotion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { EDITORIAL_EASE, drawerPanel, drawerScrim } from "@/lib/motion";

const CloseContext = createContext<() => void>(() => {});

/** Close button rendered inside the server-built case study body. */
export function DrawerClose() {
  const close = useContext(CloseContext);
  return (
    <button
      type="button"
      onClick={close}
      aria-keyshortcuts="Escape"
      className="tabular-meta text-meta inline-flex min-h-11 select-none items-center gap-2 rounded-control px-2 text-muted transition-colors duration-[160ms] ease-editorial hover:text-ink active:scale-[0.97]"
    >
      <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
      <span>
        Close <span aria-hidden="true">[Esc]</span>
      </span>
    </button>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex="-1"])';

/** The element that opened the drawer, kept across "Next project" swaps. */
let returnFocusTo: HTMLElement | null = null;

const reducedPanel = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18, ease: EDITORIAL_EASE } },
  exit: { opacity: 0, transition: { duration: 0.18, ease: EDITORIAL_EASE } },
};

type CaseStudyDrawerProps = { slug: string; children: ReactNode };

/**
 * Right slide-over for the intercepted /work/[slug] route. Closing runs the
 * 300ms exit and then calls router.back(), so the URL returns to "/".
 *
 * With Cache Components, Next keeps the previous route mounted but hidden
 * (React Activity) instead of unmounting it, so state and effects outlive a
 * close. Two consequences are handled here: `closing` is reset when the route
 * is hidden, and nothing renders unless the URL is this drawer's own, so a
 * hidden copy leaves no dialog (or duplicate ids) in the DOM.
 */
export function CaseStudyDrawer({ slug, children }: CaseStudyDrawerProps) {
  const router = useRouter();
  const lenis = useLenis();
  const reduced = useReducedMotion();
  const pathname = usePathname();
  const active = pathname.toLowerCase() === `/work/${slug}`;
  const [closing, setClosing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef(false);

  const close = useCallback(() => {
    closingRef.current = true;
    setClosing(true);
  }, []);

  // Activity hides this route on close: reset so the next visit opens fresh.
  useLayoutEffect(() => {
    return () => setClosing(false);
  }, []);

  // Each project opens at the top of its own scroll area.
  useEffect(() => {
    panelRef.current?.scrollTo({ top: 0 });
  }, [slug]);

  // Lock the page behind, make it inert, move focus in, and put it back on exit.
  useEffect(() => {
    if (!active) return;
    const root = document.getElementById("app-root");
    const html = document.documentElement;
    const previousOverflow = html.style.overflow;

    const opener = document.activeElement;
    if (
      opener instanceof HTMLElement &&
      opener !== document.body &&
      opener.isConnected &&
      !opener.closest("[data-drawer]")
    ) {
      returnFocusTo = opener;
    }

    lenis?.stop();
    html.style.overflow = "hidden";
    root?.setAttribute("inert", "");
    panelRef.current?.focus({ preventScroll: true });

    return () => {
      lenis?.start();
      html.style.overflow = previousOverflow;
      root?.removeAttribute("inert");
      if (closingRef.current) {
        returnFocusTo?.focus({ preventScroll: true });
        returnFocusTo = null;
        closingRef.current = false;
      }
    };
  }, [lenis, active]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      if (event.shiftKey && (current === first || current === panelRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close]);

  return (
    <CloseContext.Provider value={close}>
      <AnimatePresence
        onExitComplete={() => {
          // Only our own close navigates back; browser Back/Forward already moved the URL.
          if (closingRef.current) router.back();
        }}
      >
        {active && !closing ? (
          <div data-drawer className="fixed inset-0 z-50">
            <m.button
              key="scrim"
              type="button"
              tabIndex={-1}
              aria-label="Close case study drawer"
              onClick={close}
              variants={drawerScrim}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="absolute inset-0 cursor-default bg-scrim"
            />
            <m.div
              key="panel"
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`case-study-title-drawer-${slug}`}
              tabIndex={-1}
              data-lenis-prevent
              variants={reduced ? reducedPanel : drawerPanel}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="absolute inset-y-0 right-0 w-full max-w-[780px] overflow-y-auto overscroll-contain rounded-l-sheet border-l border-hairline bg-elevated shadow-sheet outline-none [--ring-offset:var(--surface-elevated)]"
            >
              {children}
            </m.div>
          </div>
        ) : null}
      </AnimatePresence>
    </CloseContext.Provider>
  );
}
