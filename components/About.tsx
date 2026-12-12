import { Section } from "@/components/Section";
import { about, personalDetail } from "@/data/portfolio";
import { pad } from "@/lib/utils";

export function About({ index }: { index: number }) {
  return (
    <Section id="about" index={index} label={about.label} heading={about.heading} anchor={about.anchor}>
      <div className="flex flex-col gap-14">
        <div className="flex flex-col gap-6">
          {about.paragraphs.map((paragraph) => (
            <p key={paragraph} className="text-body max-w-[65ch] text-ink">
              {paragraph}
            </p>
          ))}
          {personalDetail ? <p className="text-body max-w-[65ch] text-ink">{personalDetail}</p> : null}
        </div>

        <ol role="list" className="border-b border-hairline">
          {about.principles.map((principle, i) => (
            <li
              key={principle.title}
              className="grid gap-x-6 gap-y-2 border-t border-hairline py-7 sm:grid-cols-[3rem_1fr]"
            >
              <span className="tabular-meta text-meta pt-2 text-muted">{pad(i + 1)}</span>
              <div className="flex flex-col gap-2">
                <h3 className="text-h3 font-display text-ink">{principle.title}</h3>
                <p className="text-body max-w-[58ch] text-muted">{principle.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}
