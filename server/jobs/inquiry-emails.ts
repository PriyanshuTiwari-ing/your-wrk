import "server-only";
import { createElement } from "react";
import { getEnv } from "@/env";
import { sendEmail, type SendEmailResult } from "@/server/email/send";
import ClientConfirmation, { subject as clientSubject, text as clientText } from "@/server/email/templates/ClientConfirmation";
import FounderNotification, { subject as founderSubject, text as founderText } from "@/server/email/templates/FounderNotification";
import type { Inquiry } from "@/server/db/queries/inquiries";

/**
 * The two emails an inquiry triggers. Each has a stable Resend idempotency key, so sending twice (a retry, or a
 * crashed worker's event claimed again) delivers once. Never call this inside a transaction.
 */

export function sendClientConfirmation(inquiry: Inquiry): Promise<SendEmailResult> {
  const props = { name: inquiry.name, message: inquiry.message };
  return sendEmail({
    to: inquiry.email,
    subject: clientSubject(),
    react: createElement(ClientConfirmation, props),
    text: clientText(props),
    idempotencyKey: `inq-${inquiry.id}-client`,
    tags: { type: "inquiry_client" },
  });
}

export function sendFounderNotification(inquiry: Inquiry): Promise<SendEmailResult> {
  const env = getEnv();
  const props = {
    inquiryId: inquiry.id,
    baseUrl: env.APP_URL,
    name: inquiry.name,
    email: inquiry.email,
    company: inquiry.company,
    subject: inquiry.subject,
    projectType: inquiry.projectType,
    budget: inquiry.budget,
    timeline: inquiry.timeline,
    message: inquiry.message,
  };
  return sendEmail({
    to: env.FOUNDER_EMAIL,
    replyTo: inquiry.email,
    subject: founderSubject(inquiry.name),
    react: createElement(FounderNotification, props),
    text: founderText(props),
    idempotencyKey: `inq-${inquiry.id}-founder`,
    tags: { type: "inquiry_founder" },
  });
}
