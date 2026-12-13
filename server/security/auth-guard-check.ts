import "server-only";
import { AppError } from "@/server/errors";

/** The admin decision, free of the request: kept apart from auth-guard.ts so it can be tested without Next. */

export type AdminIdentity = { userId: string; email: string; role: "admin" };

type SessionUser = {
  id: string;
  email: string;
  role?: string | null | undefined;
  banned?: boolean | null | undefined;
  twoFactorEnabled?: boolean | null | undefined;
};

/** The decision itself, without the request: UNAUTHORIZED without a session, FORBIDDEN unless an allowed admin. */
export function checkAdmin(session: { user: SessionUser } | null | undefined, options: { mfa: boolean }): AdminIdentity {
  if (!session) throw new AppError("UNAUTHORIZED");
  const { user } = session;
  if (user.role !== "admin" || user.banned === true) throw new AppError("FORBIDDEN");
  if (options.mfa && user.twoFactorEnabled !== true) {
    throw new AppError("FORBIDDEN", { publicMessage: "Set up two-factor authentication to continue." });
  }
  return { userId: user.id, email: user.email, role: "admin" };
}

