import { HeaderClock } from "@/components/islands/HeaderClock";
import { ScrollToTopButton } from "@/components/islands/ScrollToTopButton";
import { footer } from "@/data/portfolio";
import { CONTAINER, GRID, cn } from "@/lib/utils";

export function Footer() {
  return (
    <footer className="border-t border-hairline py-12">
      <div className={cn(CONTAINER, GRID, "items-end")}>
        <div className="flex flex-col gap-2 lg:col-span-8">
          <p className="text-ui text-ink">{footer.copyright}</p>
          <p className="text-meta tabular-meta text-muted">{footer.colophon}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-8 lg:col-span-4 lg:justify-end">
          <HeaderClock showCity />
          <ScrollToTopButton />
        </div>
      </div>
    </footer>
  );
}
