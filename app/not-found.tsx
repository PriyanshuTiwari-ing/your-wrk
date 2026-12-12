import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CONTAINER, GRID, cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Page not found",
  description: "This page does not exist. Go back to the portfolio home page.",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <section aria-labelledby="not-found-heading" className="py-20 lg:py-32">
      <div className={cn(CONTAINER, GRID)}>
        <p className="tabular-meta text-meta text-muted lg:col-span-4">404 / Not found</p>
        <div className="flex flex-col gap-8 lg:col-span-8">
          <h1 id="not-found-heading" className="text-display text-balance max-w-[14ch] font-display text-ink">
            This page isn&apos;t here.
          </h1>
          <p className="text-lead max-w-[48ch] text-muted">
            The link may be old, or the case study may have moved.
          </p>
          <Link
            href="/"
            className="text-ui inline-flex min-h-11 w-fit select-none items-center gap-2 rounded-control bg-accent px-5 text-accent-ink transition-colors duration-[160ms] ease-editorial hover:bg-accent-hover active:scale-[0.97]"
          >
            Back to the index
            <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
