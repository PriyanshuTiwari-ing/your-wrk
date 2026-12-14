import { z } from "@/shared/zod";

/**
 * Text building blocks shared by the validators. Client forms import these too, so nothing here may depend on the server.
 * Every string has a maximum, and nothing here accepts control characters that could split a header or a log line.
 */

/** No control characters (CR/LF would allow header injection), no line or paragraph separators. */
export const SINGLE_LINE = /^[^\u0000-\u001f\u007f\u2028\u2029]*$/;
/** Newlines and tabs are fine in long text; other control characters are not. */
export const MULTI_LINE = /^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/;
/** An HTML tag or comment. A bare "<" as in "<1h" is allowed; stored text is rendered as text, never as markup. */
export const HTML_TAG = /<\/?[a-z!][^>]*>/i;

const noMarkup = (value: string) => !HTML_TAG.test(value);
const MARKUP_MESSAGE = "Remove HTML tags.";

/** A trimmed single-line string of 1..max characters. */
export const line = (max: number) =>
  z.string().trim().min(1).max(max).regex(SINGLE_LINE).refine(noMarkup, MARKUP_MESSAGE);

/** Like `line`, but an empty value becomes undefined (a blank optional form field). */
export const optionalLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(SINGLE_LINE)
    .refine(noMarkup, MARKUP_MESSAGE)
    .transform((value) => (value === "" ? undefined : value))
    .optional();

/** Multi-line plain text of min..max characters, trimmed. */
export const paragraph = (min: number, max: number) =>
  z.string().trim().min(min).max(max).regex(MULTI_LINE).refine(noMarkup, MARKUP_MESSAGE);

/** An https URL. Anything else (javascript:, data:, http:) is refused, as the database also does. */
export const httpsUrl = z
  .string()
  .max(2048)
  .regex(/^https:\/\/[^\s]+$/, "Use a full https:// link.");
