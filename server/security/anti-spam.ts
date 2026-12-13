import "server-only";
import { AppError } from "@/server/errors";

/**
 * Cheap bot rejection that runs before any database or network work.
 *
 * - Honeypot: real visitors never see the field, so any value means a bot.
 * - Timing: a form submitted less than 3 s after it appeared was not filled in by a person.
 * - Plausibility: `startedAt` comes from the browser, so a value older than a day or in the future (beyond
 *   60 s of clock skew) is malformed input, not spam.
 */

export const MIN_FILL_MS = 3000;
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const MAX_FUTURE_SKEW_MS = 60_000;

export type HumanCheckInput = {
  website?: string | undefined;
  /** Epoch ms at which the form was shown. */
  startedAt: number;
};

/** Throws SPAM for a filled honeypot or a too-fast submission, VALIDATION for an implausible timestamp. */
export function assertHuman(input: HumanCheckInput, now: number = Date.now()): void {
  if (input.website !== undefined && input.website !== "") throw new AppError("SPAM");

  const age = now - input.startedAt;
  if (age < -MAX_FUTURE_SKEW_MS || age > MAX_AGE_MS) {
    throw new AppError("VALIDATION", { details: { startedAt: "Reload the page and try again." } });
  }
  if (age < MIN_FILL_MS) throw new AppError("SPAM");
}
