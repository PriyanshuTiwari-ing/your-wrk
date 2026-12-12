"use client"; // window.history.pushState, Lenis scrollTo on window

import { useLenis } from "lenis/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, MouseEvent } from "react";

type AnchorLinkProps = Omit<ComponentProps<typeof Link>, "href"> & { href: `/#${string}` };

/** In-page links glide with Lenis on the homepage and fall back to native navigation elsewhere. */
export function AnchorLink({ href, onClick, children, ...props }: AnchorLinkProps) {
  const lenis = useLenis();
  const pathname = usePathname();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (event.defaultPrevented || !plain || pathname !== "/" || !lenis) return;
    event.preventDefault();
    lenis.scrollTo(href.slice(1));
    window.history.pushState(null, "", href);
  }

  return (
    <Link href={href} onClick={handleClick} {...props}>
      {children}
    </Link>
  );
}
