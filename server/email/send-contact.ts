import "server-only";
import { env } from "@/env";
import { escapeHtml } from "@/server/email/escape-html";
import type { ContactInput } from "@/server/validators/contact";
import { logger } from "@/server/log/logger";

export type SendResult = "sent" | "not_configured" | "failed";

const RESEND_URL = "https://api.resend.com/emails";
const TIMEOUT_MS = 8000;

/** Every user-supplied value goes through escapeHtml before it reaches the HTML body. */
export function renderHtml({ name, email, subject, message }: ContactInput): string {
  const rows = [
    ["Name", escapeHtml(name)],
    ["Email", escapeHtml(email)],
    ["Subject", escapeHtml(subject ?? "")],
  ] as const;
  const table = rows
    .map(([label, value]) => `<tr><th align="left" style="padding:0 16px 4px 0">${label}</th><td>${value}</td></tr>`)
    .join("");
  return `<table>${table}</table><p style="white-space:pre-wrap">${escapeHtml(message)}</p>`;
}

/** Plain-text alternative. Not HTML, so nothing to escape; the values are already single-line or message text. */
export function renderText({ name, email, subject, message }: ContactInput): string {
  return `Name: ${name}\nEmail: ${email}\nSubject: ${subject ?? ""}\n\n${message}`;
}

/**
 * Sends one message through Resend. Never throws and never returns provider
 * detail: callers get a coarse result, and details are logged without any
 * visitor content.
 */
export async function sendContactEmail(input: ContactInput): Promise<SendResult> {
  const { RESEND_API_KEY: apiKey, CONTACT_FROM_EMAIL: from, CONTACT_TO_EMAIL: to } = env;
  if (!apiKey || !from || !to) return "not_configured";

  try {
    const response = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: input.email,
        subject: `Portfolio contact: ${input.subject?.trim() || input.name}`,
        html: renderHtml(input),
        text: renderText(input),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      logger.warn({ status: response.status }, "contact: Resend rejected the request");
      return "failed";
    }
    return "sent";
  } catch (error) {
    logger.warn({ errorName: error instanceof Error ? error.name : "unknown" }, "contact: Resend request failed");
    return "failed";
  }
}
