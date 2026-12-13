import { Heading, Link, Section, Text } from "@react-email/components";
import { emailCopy } from "@/data/portfolio";
import { Layout, colors, fonts } from "./layout";

export type FounderNotificationProps = {
  inquiryId: string;
  /** Public base URL of the site, for the admin link. */
  baseUrl: string;
  name: string;
  email: string;
  company?: string | null | undefined;
  subject?: string | null | undefined;
  projectType: string;
  budget: string;
  timeline?: string | null | undefined;
  message: string;
};

const copy = emailCopy.founder;

export const subject = (name: string): string => copy.subject(name.replace(/[\r\n]+/g, " ").trim().slice(0, 120));

export function adminUrl(baseUrl: string, inquiryId: string): string {
  return new URL(`/admin/leads/${encodeURIComponent(inquiryId)}`, baseUrl).toString();
}

function rows(props: FounderNotificationProps): [string, string][] {
  const { labels } = copy;
  const all: [string, string | null | undefined][] = [
    [labels.name, props.name],
    [labels.email, props.email],
    [labels.company, props.company],
    [labels.subject, props.subject],
    [labels.projectType, props.projectType],
    [labels.budget, props.budget],
    [labels.timeline, props.timeline],
  ];
  return all.filter((row): row is [string, string] => typeof row[1] === "string" && row[1] !== "");
}

/** The plain-text version, for clients that do not render HTML. */
export function text(props: FounderNotificationProps): string {
  return [
    ...rows(props).map(([label, value]) => `${label}: ${value}`),
    "",
    `${copy.labels.message}:`,
    props.message,
    "",
    adminUrl(props.baseUrl, props.inquiryId),
  ].join("\n");
}

export default function FounderNotification(props: FounderNotificationProps) {
  return (
    <Layout preview={`${props.name}: ${props.message.slice(0, 80)}`}>
      <Heading as="h1" style={{ margin: "0 0 16px", fontFamily: fonts.display, fontSize: "20px", lineHeight: "28px" }}>
        {copy.subject(props.name)}
      </Heading>
      <Section style={{ margin: "0 0 16px" }}>
        {rows(props).map(([label, value]) => (
          <Text key={label} style={{ margin: "0 0 6px", fontSize: "15px", lineHeight: "22px" }}>
            <span style={{ fontFamily: fonts.mono, fontSize: "12px", color: colors.muted }}>{label} </span>
            {value}
          </Text>
        ))}
      </Section>
      <Text style={{ margin: "0 0 4px", fontFamily: fonts.mono, fontSize: "12px", color: colors.muted }}>
        {copy.labels.message}
      </Text>
      <Text style={{ margin: "0 0 24px", fontSize: "15px", lineHeight: "24px", whiteSpace: "pre-wrap" }}>
        {props.message}
      </Text>
      <Link href={adminUrl(props.baseUrl, props.inquiryId)} style={{ color: colors.accent, fontSize: "15px" }}>
        {copy.openInAdmin}
      </Link>
    </Layout>
  );
}
