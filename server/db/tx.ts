import "server-only";
import { sql } from "drizzle-orm";
import { appDb } from "@/server/db/client";
import { AppError } from "@/server/errors";

/**
 * The only way application code runs a query. Every query goes through a transaction that first
 * switches to a non-login group role, so the connection's own login role (which has no table
 * privileges) is never what a query runs as, and a forgotten switch fails closed.
 */

/** The group roles a transaction may switch to. */
export type DbRole = "app_anon" | "app_admin" | "app_worker";

export type TxContext = {
  role: DbRole;
  /** Exposed to row-level security policies as current_setting('app.user_id'). */
  userId?: string | undefined;
  /** Exposed as current_setting('app.request_id'), for audit rows and log correlation. */
  requestId?: string | undefined;
};

/** The transaction handle a service receives. */
export type Tx = Parameters<Parameters<typeof appDb.transaction>[0]>[0];

const DB_ROLES: readonly string[] = ["app_anon", "app_admin", "app_worker"];

function assertRole(role: unknown): asserts role is DbRole {
  if (typeof role !== "string" || !DB_ROLES.includes(role)) {
    // The value is left out of the cause on purpose: it is not trusted, and logs should not carry it.
    throw new AppError("INTERNAL", { cause: new Error("withTx was called with an unknown database role") });
  }
}

/**
 * Runs `fn` in a transaction as `ctx.role`.
 *
 * - set_config(..., true) is transaction-local, equivalent to SET LOCAL. It is safe under PgBouncer
 *   transaction pooling, and the role and settings disappear at COMMIT or ROLLBACK, so there is
 *   nothing to reset and a pooled connection never carries one request's role into the next.
 * - Values are bound parameters, never interpolated into the SQL.
 * - Do not make network calls (email, HTTP) inside `fn`: they hold a connection and a transaction
 *   open while they wait. ESLint rejects direct fetch() and send*() calls in the callback.
 * - Do not nest withTx inside `fn`; a second transaction takes a second connection from a pool of five.
 */
export async function withTx<T>(ctx: TxContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  assertRole(ctx.role);

  return appDb.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('role', ${ctx.role}, true),
                 set_config('app.user_id', ${ctx.userId ?? ""}, true),
                 set_config('app.request_id', ${ctx.requestId ?? ""}, true)`,
    );
    return fn(tx);
  });
}

/**
 * The health probe's connectivity check: runs `select 1` and nothing else, as the login role, with
 * no role switch (it touches no table). Resolves when the database answers and rejects when it does not.
 */
export async function appDbForHealth(): Promise<void> {
  await appDb.execute(sql`select 1`);
}
