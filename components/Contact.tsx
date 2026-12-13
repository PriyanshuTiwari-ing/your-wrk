import { ArrowRight, ArrowUpRight } from "lucide-react";
import { CopyEmailButton } from "@/components/CopyEmailButton";
import { MagneticButton } from "@/components/islands/MagneticButton";
import { Section } from "@/components/Section";
import { bookingHref, contact, contactSection, getChannels } from "@/data/portfolio";
import { externalLinkProps, safeHref } from "@/lib/security/href";

export function Contact({ index }: { index: number }) {
  // Every outbound href passes safeHref (https or mailto only); a bad value hides the channel or falls back to #contact.
  const channels = getChannels().filter((channel) => safeHref(channel.href) !== null);
  const booking = safeHref(bookingHref) ?? "#contact";

  return (
    <Section
      id="contact"
      index={index}
      label={contactSection.label}
      heading={contactSection.heading}
      anchor={contactSection.anchor}
    >
      <div className="flex flex-col gap-12">
        <div className="flex flex-col gap-6">
          <p className="text-lead max-w-[58ch] text-ink">{contactSection.body}</p>
          <p className="tabular-meta text-meta text-muted">{contact.replySla}</p>
          <div className="flex flex-wrap items-center gap-3">
            <MagneticButton href={booking}>
              Book a scoping call
              <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </MagneticButton>
            <CopyEmailButton email={contact.email} />
          </div>
        </div>

        <ul role="list" className="border-b border-hairline">
          {channels.map((channel) => (
            <li key={channel.label} className="border-t border-hairline">
              <a
                href={channel.href}
                {...externalLinkProps(channel.href)}
                className="group flex min-h-14 select-none items-center justify-between gap-6 py-4 transition-colors duration-[160ms] ease-editorial hover:text-accent"
              >
                <span className="tabular-meta text-meta text-muted">{channel.label}</span>
                <span className="text-ui flex items-center gap-2 text-ink group-hover:text-accent">
                  {channel.display}
                  <ArrowUpRight
                    className="size-4 transition-transform duration-[160ms] ease-editorial group-hover:translate-x-[2px] group-hover:-translate-y-[2px]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
