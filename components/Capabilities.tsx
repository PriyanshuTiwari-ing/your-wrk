import { Section } from "@/components/Section";
import { capabilities, capabilitiesSection } from "@/data/portfolio";
import { pad } from "@/lib/utils";

/** 2x2 matrix. Hairlines are the 1px gaps between cells, so every line is drawn once. */
export function Capabilities({ index }: { index: number }) {
  return (
    <Section
      id="capabilities"
      index={index}
      label={capabilitiesSection.label}
      heading={capabilitiesSection.heading}
      anchor={capabilitiesSection.anchor}
    >
      <ul role="list" className="grid grid-cols-1 gap-px border border-hairline bg-hairline md:grid-cols-2">
        {capabilities.map((capability, i) => (
          <li key={capability.title} className="flex flex-col gap-6 bg-canvas p-6 sm:p-8">
            <div className="flex flex-col gap-3">
              <p className="tabular-meta text-meta text-muted">{pad(i + 1)}</p>
              <h3 className="text-h3 font-display text-ink">{capability.title}</h3>
            </div>
            <ul role="list" className="flex flex-col gap-2">
              {capability.deliverables.map((item) => (
                <li key={item} className="text-body text-ink">
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-auto flex flex-col gap-2 border-t border-hairline pt-5">
              <p className="tabular-meta text-meta text-muted">Weekly stack</p>
              <p className="tabular-meta text-meta text-ink">{capability.stack.join(" · ")}</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
