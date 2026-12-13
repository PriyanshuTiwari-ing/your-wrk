import { z } from "@/shared/zod";
import { line, optionalLine, paragraph } from "./text";

/**
 * The contact / project inquiry form. One schema for the client form and the server handler.
 * Unknown keys are rejected. Every string has a maximum.
 */

/** Mirrors the `budget_band` database enum (a unit test keeps the two equal). */
export const BUDGET_BANDS = ["under_5k", "5k_15k", "15k_50k", "50k_plus", "undisclosed"] as const;
export type BudgetBand = (typeof BUDGET_BANDS)[number];

export const MIN_MESSAGE_LENGTH = 20;
export const MAX_MESSAGE_LENGTH = 5000;

const utmValue = z.string().trim().max(100);

export const InquiryUtm = z.strictObject({
  utm_source: utmValue.optional(),
  utm_medium: utmValue.optional(),
  utm_campaign: utmValue.optional(),
  utm_term: utmValue.optional(),
  utm_content: utmValue.optional(),
});

export const InquiryInput = z.strictObject({
  name: line(120),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  company: optionalLine(120),
  /** One line, as the contact form's subject field. */
  subject: optionalLine(150),
  /** Free text, optional: the contact form has no such field. The service stores "General inquiry" when it is missing. */
  projectType: optionalLine(60),
  /** Optional: the service stores "undisclosed" when it is missing. */
  budget: z.enum(BUDGET_BANDS).optional(),
  timeline: optionalLine(120),
  message: paragraph(MIN_MESSAGE_LENGTH, MAX_MESSAGE_LENGTH),
  /** Honeypot: real visitors never see the field, so it is always empty. */
  website: z.string().max(0).optional(),
  /** Epoch ms at which the form was shown. */
  startedAt: z.number().int().positive(),
  turnstileToken: z.string().min(10).max(2048),
  utm: InquiryUtm.optional(),
});

/** What the server receives and the form sends after validation (email lower-cased, blanks removed). */
export type InquiryInput = z.infer<typeof InquiryInput>;
/** What a form may hold before validation. */
export type InquiryFormValues = z.input<typeof InquiryInput>;
