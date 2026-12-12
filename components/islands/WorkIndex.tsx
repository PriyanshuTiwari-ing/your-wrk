"use client"; // pointer and focus events for the hover preview

import { ArrowUpRight } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useState } from "react";
import { ProjectVisual, VISUAL_SIZES } from "@/components/ProjectVisual";
import { Section } from "@/components/Section";
import { workSection, type Project } from "@/data/portfolio";
import { previewPop } from "@/lib/motion";
import { pad } from "@/lib/utils";

type WorkIndexProps = { projects: Project[]; index: number };

/**
 * Hairline-divided index. On hover-capable desktops the preview lives in the
 * sticky rail (no cursor chasing, nothing to jitter); elsewhere every row
 * carries its own 16:10 frame.
 */
export function WorkIndex({ projects, index }: WorkIndexProps) {
  const [active, setActive] = useState<string | null>(null);

  const preview = (
    <div
      aria-hidden="true"
      className="relative mt-4 hidden aspect-[16/10] w-full rounded-panel border border-hairline bg-subtle hoverable:block"
    >
      <p className="tabular-meta text-meta absolute inset-0 flex items-center justify-center text-muted">
        Hover a row to preview
      </p>
      {projects.map((project) => (
        <m.div
          key={project.slug}
          className="absolute inset-0"
          variants={previewPop}
          initial={false}
          animate={active === project.slug ? "visible" : "hidden"}
          style={{ pointerEvents: "none" }}
        >
          <ProjectVisual project={project} sizes={VISUAL_SIZES.rail} className="rounded-panel border-0" />
        </m.div>
      ))}
    </div>
  );

  return (
    <Section
      id="work"
      index={index}
      label={workSection.label}
      heading={workSection.heading}
      anchor={workSection.anchor}
      railExtra={preview}
    >
      {/* Pointer and blur only clear the decorative preview; the links inside are the controls. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <ul
        role="list"
        className="border-b border-hairline"
        onPointerLeave={() => { setActive(null); }}
        onBlur={() => { setActive(null); }}
      >
        {projects.map((project, i) => (
          <li key={project.slug} className="border-t border-hairline">
            <Link
              href={`/work/${project.slug}`}
              scroll={false}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setActive(project.slug);
              }}
              onFocus={() => { setActive(project.slug); }}
              className="group relative isolate grid select-none grid-cols-[2.25rem_1fr_auto] gap-x-4 py-7 before:absolute before:inset-y-0 before:-inset-x-4 before:-z-10 before:rounded-control before:bg-subtle before:opacity-0 before:transition-opacity before:duration-[160ms] before:ease-editorial hover:before:opacity-100 active:scale-[0.99] sm:grid-cols-[3rem_1fr_auto]"
            >
              <div className="col-span-3 mb-6 hoverable:hidden">
                <ProjectVisual project={project} sizes={VISUAL_SIZES.row} />
              </div>

              <span className="tabular-meta text-meta pt-2 text-muted">{pad(i + 1)}</span>

              <span className="flex flex-col gap-2">
                <span className="text-h3 font-display text-ink">{project.title}</span>
                <span className="text-body max-w-[52ch] text-muted">{project.outcome}</span>
                <span className="tabular-meta text-meta mt-1 flex flex-wrap items-center gap-2 text-muted">
                  <span>{project.domain}</span>
                  {project.sample ? (
                    <span className="rounded-control border border-strong px-2 py-0.5">Sample</span>
                  ) : null}
                </span>
              </span>

              <span className="flex flex-col items-end gap-3 pt-2">
                <span className="tabular-meta text-meta text-muted">{project.year}</span>
                <ArrowUpRight
                  className="size-5 text-ink transition-transform duration-[160ms] ease-editorial group-hover:translate-x-[2px] group-hover:-translate-y-[2px] motion-reduce:transition-none"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
