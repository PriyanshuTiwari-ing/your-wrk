/**
 * Renders both email templates to HTML and plain-text files, for a look in a browser or a mail client.
 * Run with `npm run email:preview [outDir]` (default /tmp/email-preview). Uses sample data only.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { render } from "@react-email/components";
import ClientConfirmation, { subject as clientSubject, text as clientText } from "../server/email/templates/ClientConfirmation";
import FounderNotification, { subject as founderSubject, text as founderText } from "../server/email/templates/FounderNotification";

const out = process.argv[2] ?? "/tmp/email-preview";
mkdirSync(out, { recursive: true });

const client = { name: "Ada Lovelace", message: "We need a fast marketing site and a small admin, ideally live in March." };
const founder = {
  inquiryId: "0b7a1a8e-2f3c-4d5e-8f90-123456789abc",
  baseUrl: "https://savriol.com",
  name: "Ada Lovelace",
  email: "ada@example.com",
  company: "Analytical Engines Ltd",
  subject: "A new site",
  projectType: "General inquiry",
  budget: "15k_50k",
  timeline: "March",
  message: client.message,
};

async function main(): Promise<void> {
  const files: [string, string][] = [
    ["client.html", await render(<ClientConfirmation {...client} />)],
    ["client.txt", `Subject: ${clientSubject()}\n\n${clientText(client)}\n`],
    ["founder.html", await render(<FounderNotification {...founder} />)],
    ["founder.txt", `Subject: ${founderSubject(founder.name)}\n\n${founderText(founder)}\n`],
  ];
  for (const [name, content] of files) {
    writeFileSync(`${out}/${name}`, content);
    console.log(`email:preview: ${out}/${name} (${content.length} bytes)`);
  }
}

void main();
