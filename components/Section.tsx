import type { ReactNode } from "react";
import { Reveal } from "@/components/islands/Reveal";
import { CONTAINER, GRID, cn, pad } from "@/lib/utils";

type SectionProps = {
  id: string;
  index: number;
  label: string;
  heading: string;
  anchor: string;
  /** Extra content under the anchor sentence in the sticky rail. */
  railExtra?: ReactNode;
  children: ReactNode;
};

/** The one layout primitive: sticky 4-column rail + 8-column canvas, a single top hairline. */
export function Section({ id, index, label, heading, anchor, railExtra, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="border-t border-hairline py-20 lg:py-32">
      <Reveal className={cn(CONTAINER, GRID)}>
        <div className="flex flex-col gap-5 lg:sticky lg:top-[calc(var(--header-h)+2rem)] lg:col-span-4 lg:self-start">
          <p className="tabular-meta text-meta text-muted">
            {pad(index)} / {label}
          </p>
          <h2 id={`${id}-heading`} className="text-h2 text-balance font-display text-ink">
            {heading}
          </h2>
          <p className="text-body max-w-[34ch] text-muted">{anchor}</p>
          {railExtra}
        </div>
        <div className="lg:col-span-8">{children}</div>
      </Reveal>
    </section>
  );
}
