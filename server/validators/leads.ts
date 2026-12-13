import "server-only";
import { inquiryStatus } from "@/server/db/schema/crm";
import { z } from "@/shared/zod";
import { CursorToken, PageLimit, Uuid } from "./common";

/** Inputs of the admin leads service, actions and route. Unknown keys are rejected. */

export const LeadStatus = z.enum(inquiryStatus.enumValues);

/** What the list page and the API accept in the query string: all optional, `cursor` is the opaque token. */
export const LeadListQuery = z.strictObject({
  status: LeadStatus.optional(),
  cursor: CursorToken.optional(),
  limit: PageLimit,
});

export const LeadStatusUpdate = z.strictObject({
  id: Uuid,
  /** The version the admin was looking at; the update only applies if the lead is still at it. */
  expectedVersion: z.coerce.number().int().positive(),
  status: LeadStatus,
});
export type LeadStatusUpdate = z.infer<typeof LeadStatusUpdate>;
