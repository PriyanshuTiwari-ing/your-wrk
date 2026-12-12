import { ArrowDown, ArrowRight } from "lucide-react";
import { AnchorLink } from "@/components/islands/AnchorLink";
import { MagneticButton } from "@/components/islands/MagneticButton";
import { HeroItem, HeroStagger } from "@/components/islands/Reveal";
import { bookingHref, hero, site } from "@/data/portfolio";
import { CONTAINER, GRID, cn, pad } from "@/lib/utils";

export function Hero() {
  return (
    <section aria-labelledby="hero-heading" className="pt-20 lg:pt-32">
      <HeroStagger className={cn(CONTAINER, "flex flex-col gap-12 lg:gap-16")}>
        <HeroItem>
          <h1
            id="hero-heading"
            className="text-display text-balance max-w-[18ch] font-display text-ink lg:col-span-10"
          >
            {hero.headline}
          </h1>
        </HeroItem>

        <HeroItem className={GRID}>
          <div className="flex flex-col gap-3 lg:col-span-4">
            <p className="text-ui flex items-center gap-2 text-ok">
              <span aria-hidden="true" className="size-2 rounded-full bg-ok" />
              {site.availability}
            </p>
            {hero.meta.map((line) => (
              <p key={line} className="tabular-meta text-meta text-muted">
                {line}
              </p>
            ))}
          </div>
          <div className="flex flex-col gap-8 lg:col-span-8">
            <p className="text-lead max-w-[60ch] text-ink">{hero.positioning}</p>
            <div className="flex flex-wrap items-center gap-3">
              <MagneticButton href={bookingHref}>
                {hero.primaryCta}
                <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
              </MagneticButton>
              <AnchorLink
                href="/#work"
                className="text-ui inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-control border border-strong px-5 text-ink transition-colors duration-[160ms] ease-editorial hover:border-ink active:scale-[0.97]"
              >
                {hero.secondaryCta}
                <ArrowDown className="size-4" strokeWidth={1.5} aria-hidden="true" />
              </AnchorLink>
            </div>
          </div>
        </HeroItem>

        <HeroItem className="pb-14 lg:pb-24">
          <ul
            role="list"
            className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-hairline pt-6 md:grid-cols-4"
          >
            {hero.focus.map((item, i) => (
              <li key={item} className="flex flex-col gap-1">
                <span className="tabular-meta text-meta text-muted">{pad(i + 1)}</span>
                <span className="text-ui text-ink">{item}</span>
              </li>
            ))}
          </ul>
        </HeroItem>
      </HeroStagger>
    </section>
  );
}
