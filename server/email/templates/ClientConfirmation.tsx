import { Heading, Hr, Section, Text } from "@react-email/components";
import { contact, emailCopy } from "@/data/portfolio";
import { Layout, colors, fonts } from "./layout";

/** Longest piece of the visitor's message repeated back to them. */
export const MAX_ECHO = 300;

export type ClientConfirmationProps = {
  /** The visitor's full name; only the first word is used. */
  name: string;
  message: string;
};

const copy = emailCopy.client;

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

function echo(message: string): string {
  const text = message.trim();
  return text.length > MAX_ECHO ? `${text.slice(0, MAX_ECHO).trimEnd()}…` : text;
}

export const subject = (): string => copy.subject;

/** The plain-text version, for clients that do not render HTML. */
export function text({ name, message }: ClientConfirmationProps): string {
  return [
    copy.heading(firstName(name)),
    "",
    `${copy.received} ${contact.replySla}`,
    copy.next,
    "",
    `${copy.quoteLabel}:`,
    echo(message),
    "",
    copy.signOff,
  ].join("\n");
}

export default function ClientConfirmation({ name, message }: ClientConfirmationProps) {
  return (
    <Layout preview={`${copy.received} ${contact.replySla}`}>
      <Heading as="h1" style={{ margin: "0 0 16px", fontFamily: fonts.display, fontSize: "24px", lineHeight: "32px" }}>
        {copy.heading(firstName(name))}
      </Heading>
      <Text style={{ margin: "0 0 12px", fontSize: "16px", lineHeight: "24px" }}>
        {copy.received} {contact.replySla}
      </Text>
      <Text style={{ margin: "0 0 24px", fontSize: "16px", lineHeight: "24px" }}>{copy.next}</Text>
      <Hr style={{ borderColor: colors.hairline, margin: "0 0 16px" }} />
      <Section>
        <Text style={{ margin: "0 0 8px", fontFamily: fonts.mono, fontSize: "12px", color: colors.muted }}>
          {copy.quoteLabel}
        </Text>
        <Text style={{ margin: "0 0 24px", fontSize: "14px", lineHeight: "22px", color: colors.muted, whiteSpace: "pre-wrap" }}>
          {echo(message)}
        </Text>
      </Section>
      <Text style={{ margin: 0, fontSize: "14px", color: colors.muted }}>{copy.signOff}</Text>
    </Layout>
  );
}
