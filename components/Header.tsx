import Link from "next/link";
import { AnchorLink } from "@/components/islands/AnchorLink";
import { HeaderClock } from "@/components/islands/HeaderClock";
import { ThemeToggle } from "@/components/islands/ThemeToggle";
import { nav, site } from "@/data/portfolio";
import { CONTAINER, cn } from "@/lib/utils";

const linkClass =
  "text-ui inline-flex min-h-11 select-none items-center text-muted transition-colors duration-[160ms] ease-editorial hover:text-ink";

/**
 * 3 / 6 / 3 header. The four links stay visible at every width: below 768px
 * they sit on their own row, so there is no hamburger anywhere.
 */
export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/90 backdrop-blur-md">
      <div className={cn(CONTAINER, "grid grid-cols-[1fr_auto] items-center gap-x-4 md:grid-cols-12 md:gap-6")}>
        <Link
          href="/"
          className="text-ui inline-flex min-h-12 select-none items-center font-display text-base text-ink md:col-span-3 md:min-h-16"
        >
          {site.name}
        </Link>

        <nav
          aria-label="Primary"
          className="order-last col-span-2 flex min-h-11 items-center justify-between gap-4 md:order-none md:col-span-6 md:min-h-16 md:justify-center md:gap-10"
        >
          {nav.map((item) => (
            <AnchorLink key={item.href} href={`/${item.href}`} className={linkClass}>
              {item.label}
            </AnchorLink>
          ))}
        </nav>

        <div className="flex items-center justify-end gap-1 md:col-span-3 md:gap-3">
          <HeaderClock />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
