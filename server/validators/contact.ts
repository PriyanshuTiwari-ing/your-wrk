import "server-only";
import { z } from "zod";

/** No control characters (CR/LF would allow header injection), no line or paragraph separators. */
const singleLine = /^[^\u0000-\u001f\u007f\u2028\u2029]*$/;

export const MIN_FILL_MS = 3000;

export const contactSchema = z.strictObject({
  name: z.string().trim().min(1).max(100).regex(singleLine),
  email: z.email().max(254),
  subject: z.string().trim().max(150).regex(singleLine).optional(),
  // Newlines and tabs are fine in a message; other control characters are not.
  message: z
    .string()
    .trim()
    .min(1)
    .max(5000)
    .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/),
  /** Honeypot: real visitors never see it, so it is always empty. */
  company: z.string().max(0).optional(),
  /** Epoch ms at which the form was shown. */
  startedAt: z.number().int().positive(),
});

export type ContactInput = z.infer<typeof contactSchema>;
