import { Section } from "@/components/Section";
import { journeySection, milestones } from "@/data/portfolio";

/** Hairline ledger: Period · Role / Venture · Focus · Milestone. Rendered only with 2+ entries. */
export function Journey({ index }: { index: number }) {
  return (
    <Section
      id="journey"
      index={index}
      label={journeySection.label}
      heading={journeySection.heading}
      anchor={journeySection.anchor}
    >
      <ol role="list" className="border-b border-hairline">
        {milestones.map((entry) => (
          <li
            key={`${entry.period}-${entry.venture}`}
            className="grid gap-x-6 gap-y-2 border-t border-hairline py-6 md:grid-cols-[6rem_1fr_1fr]"
          >
            <span className="tabular-meta text-meta pt-1 text-muted">{entry.period}</span>
            <div className="flex flex-col gap-1">
              <p className="text-ui text-ink">
                {entry.role} · {entry.venture}
              </p>
              <p className="text-body text-muted">{entry.focus}</p>
            </div>
            <p className="text-body text-ink">{entry.milestone}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}
