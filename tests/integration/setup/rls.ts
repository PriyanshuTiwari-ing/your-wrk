import { type Client, DatabaseError } from "pg";

/** Helpers shared by the RLS suites. Nothing here connects as a superuser. */

export const NO_PRIVILEGE = /^permission denied for table /;
export const RLS_VIOLATION = /^new row violates row-level security policy/;

/** The error a statement raises. Fails the test if the statement succeeds. */
export async function failure(statement: Promise<unknown>): Promise<DatabaseError> {
  try {
    await statement;
  } catch (error) {
    if (error instanceof DatabaseError) return error;
    throw error;
  }
  throw new Error("expected the statement to fail, but it succeeded");
}

/**
 * BEGIN; set_config('role', role, true) [and any transaction-local settings]; fn; ROLLBACK.
 * This is what the app's withTx does, minus the commit.
 */
export async function asRole<T>(
  client: Client,
  role: string,
  fn: (c: Client) => Promise<T>,
  settings: Record<string, string> = {},
): Promise<T> {
  await client.query("begin");
  try {
    await client.query("select set_config('role', $1, true)", [role]);
    for (const [name, value] of Object.entries(settings)) {
      await client.query("select set_config($1, $2, true)", [name, value]);
    }
    return await fn(client);
  } finally {
    await client.query("rollback");
  }
}

/** BEGIN ... ROLLBACK on a connection that logs in as the role itself (no set_config). */
export async function inTx<T>(client: Client, fn: (c: Client) => Promise<T>): Promise<T> {
  await client.query("begin");
  try {
    return await fn(client);
  } finally {
    await client.query("rollback");
  }
}
