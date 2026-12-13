import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { DrawerClose } from "@/components/islands/CaseStudyDrawer";
import { ProjectVisual, VISUAL_SIZES } from "@/components/ProjectVisual";
import { getNextProject, getProjectIndex, type Project } from "@/data/portfolio";
import { externalLinkProps, safeHref } from "@/lib/security/href";
import { cn, pad } from "@/lib/utils";

type CaseStudyContentProps = {
  project: Project;
  /** "drawer" renders inside the slide-over; "page" is the standalone route. */
  variant: "drawer" | "page";
};

const beatLabel = "tabular-meta text-meta text-muted";

/** Shared by the intercepted drawer and the standalone /work/[slug] page. */
export function CaseStudyContent({ project, variant }: CaseStudyContentProps) {
  const isDrawer = variant === "drawer";
  const next = getNextProject(project.slug);
  const Title = isDrawer ? "h2" : "h1";
  const Beat = isDrawer ? "h3" : "h2"; // one level under the title, no skipped level
  // Every outbound href passes safeHref (https or mailto only); a bad value hides the link.
  const liveHref = safeHref(project.links.live);
  const demoHref = safeHref(project.links.demo);
  const repoHref = safeHref(project.links.repo);
  const links = [
    liveHref ? { label: "Live site", href: liveHref } : null,
    demoHref ? { label: "Demo", href: demoHref } : null,
    repoHref ? { label: "Repository", href: repoHref } : null,
  ].filter((link): link is { label: string; href: string } => link !== null);

  const beats = [
    { label: "Context & bottleneck", body: project.context },
    { label: "Architecture & execution", body: project.architecture },
    { label: "Measurable outcome", body: project.result },
  ];

  return (
    <article className={cn("flex flex-col", !isDrawer && "mx-auto w-full max-w-[52rem]")}>
      <div
        className={cn(
          "z-10 flex min-h-14 items-center justify-between gap-4 border-b border-hairline bg-elevated px-5 sm:px-8",
          isDrawer ? "sticky top-0" : "sticky top-[var(--header-h)]",
        )}
      >
        <p className="tabular-meta text-meta truncate text-muted">
          {pad(getProjectIndex(project.slug))} / {project.client} · {project.year}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          {liveHref ? (
            <a
              href={liveHref}
              {...externalLinkProps(liveHref)}
              className="text-ui inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-ink transition-colors duration-[160ms] ease-editorial hover:text-accent"
            >
              Live site
              <ArrowUpRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </a>
          ) : null}
          {isDrawer ? (
            <DrawerClose />
          ) : (
            <Link
              href="/#work"
              className="text-ui inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-ink transition-colors duration-[160ms] ease-editorial hover:text-accent"
            >
              <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
              All work
            </Link>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-12 px-5 py-10 sm:px-8 sm:py-12">
        <header className="flex flex-col gap-4">
          <p className="tabular-meta text-meta flex flex-wrap items-center gap-2 text-muted">
            <span>{project.domain}</span>
            <span aria-hidden="true">·</span>
            <span>{project.role}</span>
          </p>
          <Title id={`case-study-title-${variant}-${project.slug}`} className="text-h2 text-balance font-display text-ink">
            {project.title}
          </Title>
          {project.sample ? (
            <p className="tabular-meta text-meta max-w-[58ch] text-muted">
              Sample project. The copy and figures are placeholders and will be replaced with a real case study.
            </p>
          ) : null}
        </header>

        <ProjectVisual
          project={project}
          sizes={isDrawer ? VISUAL_SIZES.drawer : VISUAL_SIZES.page}
          priority={!isDrawer}
        />

        <div className="flex flex-col gap-10">
          {beats.map((beat, i) => (
            <section key={beat.label} className="grid gap-3 border-t border-hairline pt-6">
              <Beat className={beatLabel}>
                {pad(i + 1)} / {beat.label}
              </Beat>
              <p className="text-body max-w-[65ch] text-ink">{beat.body}</p>
            </section>
          ))}
        </div>

        <dl className="grid grid-cols-1 gap-px border border-hairline bg-hairline sm:grid-cols-2">
          {project.metrics.map((metric) => (
            <div key={metric.label} className="flex flex-col gap-2 bg-elevated p-5">
              <dt className={beatLabel}>{metric.label}</dt>
              <dd className="tabular-meta flex items-baseline gap-3 font-mono text-lead text-ink">
                {metric.before ? (
                  <>
                    <span className="text-muted">{metric.before}</span>
                    <span aria-hidden="true" className="text-muted">
                      →
                    </span>
                    <span className="sr-only">to</span>
                  </>
                ) : null}
                <span>{metric.after}</span>
              </dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-col gap-5">
          <ul role="list" className="flex flex-wrap gap-2">
            {project.tags.map((tag) => (
              <li
                key={tag}
                className="tabular-meta text-meta rounded-control border border-strong px-2.5 py-1 text-muted"
              >
                {tag}
              </li>
            ))}
          </ul>
          {links.length > 0 ? (
            <ul role="list" className="flex flex-wrap gap-x-6">
              {links.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    {...externalLinkProps(link.href)}
                    className="text-ui inline-flex min-h-11 items-center gap-1 text-ink transition-colors duration-[160ms] ease-editorial hover:text-accent"
                  >
                    {link.label}
                    <ArrowUpRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      <Link
        href={`/work/${next.slug}`}
        replace={isDrawer}
        scroll={false}
        className="group flex select-none items-center justify-between gap-6 border-t border-hairline px-5 py-7 transition-colors duration-[160ms] ease-editorial hover:bg-subtle sm:px-8"
      >
        <span className="flex flex-col gap-1">
          <span className={beatLabel}>Next project</span>
          <span className="text-h3 font-display text-ink">{next.title}</span>
        </span>
        <ArrowRight
          className="size-5 shrink-0 text-ink transition-transform duration-[160ms] ease-editorial group-hover:translate-x-[2px]"
          strokeWidth={1.5}
          aria-hidden="true"
        />
      </Link>
    </article>
  );
}
