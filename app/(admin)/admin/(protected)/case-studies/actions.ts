"use server";

import { updateTag } from "next/cache";
import { z } from "@/shared/zod";
import { CASE_STUDIES_TAG, caseStudyTag } from "@/server/cache-tags";
import { AppError, toPublicError } from "@/server/errors";
import type { ActionResult } from "@/server/result";
import {
  archiveCaseStudy,
  createCaseStudy,
  publishCaseStudy,
  rollbackCaseStudy,
  softDeleteCaseStudy,
  unpublishCaseStudy,
  updateCaseStudy,
  type CaseStudyChange,
} from "@/server/services/admin-case-studies";
import { Uuid } from "@/server/validators/common";
import { CaseStudyInput, CaseStudyUpdateInput } from "@/shared/validators/case-study";

/**
 * Server Actions of the case-study CMS. Each validates every argument with Zod, calls a service that re-checks the
 * admin (adminTx), and, once the transaction has committed, invalidates the cache tags of the public pages: the list,
 * the case study, and the old slug too when it changed. `updateTag` is for Server Actions; it makes the next request
 * read fresh data.
 */

type Result = ActionResult<CaseStudyChange>;

const Versioned = z.strictObject({ id: Uuid, expectedVersion: z.number().int().positive() });
const Update = CaseStudyUpdateInput.extend({ id: Uuid });
const Rollback = Versioned.extend({ toVersion: z.number().int().positive() });

function invalidate(change: CaseStudyChange): void {
  updateTag(CASE_STUDIES_TAG);
  updateTag(caseStudyTag(change.slug));
  if (change.previousSlug) updateTag(caseStudyTag(change.previousSlug));
}

async function run(work: () => Promise<CaseStudyChange>): Promise<Result> {
  try {
    const change = await work();
    invalidate(change);
    return { ok: true, data: change };
  } catch (error) {
    return { ok: false, error: toPublicError(error) };
  }
}

/** The field errors Zod found, keyed by the field, for the form to show next to it. */
function invalid(error: z.ZodError): AppError {
  const details: Record<string, string> = {};
  for (const issue of error.issues) details[issue.path.join(".") || "form"] ??= issue.message;
  return new AppError("VALIDATION", { details });
}

export async function createCaseStudyAction(input: unknown): Promise<Result> {
  return run(async () => {
    const parsed = CaseStudyInput.safeParse(input);
    if (!parsed.success) throw invalid(parsed.error);
    return createCaseStudy(parsed.data);
  });
}

export async function updateCaseStudyAction(input: unknown): Promise<Result> {
  return run(async () => {
    const parsed = Update.safeParse(input);
    if (!parsed.success) throw invalid(parsed.error);
    const { id, expectedVersion, ...fields } = parsed.data;
    return updateCaseStudy(id, expectedVersion, fields);
  });
}

function versioned(work: (id: string, expectedVersion: number) => Promise<CaseStudyChange>) {
  return async (input: unknown): Promise<Result> =>
    run(async () => {
      const parsed = Versioned.safeParse(input);
      if (!parsed.success) throw invalid(parsed.error);
      return work(parsed.data.id, parsed.data.expectedVersion);
    });
}

export const publishCaseStudyAction = versioned(publishCaseStudy);
export const unpublishCaseStudyAction = versioned(unpublishCaseStudy);
export const archiveCaseStudyAction = versioned(archiveCaseStudy);
export const deleteCaseStudyAction = versioned(softDeleteCaseStudy);

export async function rollbackCaseStudyAction(input: unknown): Promise<Result> {
  return run(async () => {
    const parsed = Rollback.safeParse(input);
    if (!parsed.success) throw invalid(parsed.error);
    return rollbackCaseStudy(parsed.data.id, parsed.data.expectedVersion, parsed.data.toVersion);
  });
}
