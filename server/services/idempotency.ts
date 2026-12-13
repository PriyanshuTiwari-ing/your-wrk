import "server-only";
import { and, eq, lte, sql } from "drizzle-orm";
import { idempotencyKeys } from "@/server/db/schema/crm";
import { AppError } from "@/server/errors";
import { IdempotencyKey } from "@/server/validators/common";
import type { Tx } from "@/server/db/tx";

/**
 * Idempotency keys, inside the business transaction.
 *
 * `begin` runs in the same `withTx` as the business insert, and `complete` in that same transaction too.
 * So the key row and the business rows commit or roll back together. A concurrent request with the same
 * key blocks on the unique index until the first one commits, and then finds a completed key (replay), or
 * finds none if the first rolled back (and proceeds as new). A visible `in_progress` row therefore only
 * means a transaction committed without completing: the caller is told to retry shortly.
 *
 * Scopes: 'public:<name>' (app_anon) and 'admin:<name>' (app_admin). Row-level security allows only those
 * prefixes for each role. Store only minimal response bodies (ids and status), never personal data.
 */

export type IdempotencyScope = `public:${string}` | `admin:${string}`;

const SCOPE = /^(public|admin):[a-z0-9][a-z0-9_.-]{0,59}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;

export type BeginResult =
  | { kind: "new" }
  | { kind: "replay"; status: number; body: unknown };

/** JSON text with object keys sorted recursively; `undefined` members are dropped, as JSON.stringify does. */
function canonicalJson(value: unknown): string {
  switch (typeof value) {
    case "undefined":
      return "null";
    case "bigint":
    case "function":
    case "symbol":
      throw new TypeError(`cannot hash a ${typeof value}`);
    case "number":
      if (!Number.isFinite(value)) throw new TypeError("cannot hash a non-finite number");
      return JSON.stringify(value);
    case "object": {
      if (value === null) return "null";
      if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
      const withJson = value as { toJSON?: () => unknown };
      if (typeof withJson.toJSON === "function") return canonicalJson(withJson.toJSON());
      const record = value as Record<string, unknown>;
      const members = Object.keys(record)
        .sort()
        .filter((key) => record[key] !== undefined)
        .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
      return `{${members.join(",")}}`;
    }
    case "boolean":
    case "string":
      return JSON.stringify(value);
  }
}

/** SHA-256 (hex) of the value's canonical JSON, so key order never changes the hash. */
export async function canonicalSha256(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalJson(value)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function assertInputs(scope: string, key: string, requestSha256?: string): void {
  if (!SCOPE.test(scope)) throw new Error("invalid idempotency scope");
  if (!IdempotencyKey.safeParse(key).success) {
    throw new AppError("VALIDATION", { details: { idempotencyKey: "Use 16 to 64 letters, digits, - or _." } });
  }
  if (requestSha256 !== undefined && !SHA256_HEX.test(requestSha256)) throw new Error("invalid request hash");
}

/**
 * Claims the key for this request.
 * - `new`: this transaction now owns the key; do the work, then call `complete`.
 * - `replay`: the same request already completed; return `status` and `body` instead of doing the work.
 * - throws IDEMPOTENCY_MISMATCH (409): the key was used with a different request body.
 * - throws CONFLICT with retryAfter "2": the key is held by a request that has not completed.
 *
 * A key whose row has expired (and not yet been cleaned up) is claimed afresh, in the same statement.
 */
export async function begin(
  tx: Tx,
  input: { scope: IdempotencyScope; key: string; requestSha256: string; ttlHours?: number },
): Promise<BeginResult> {
  const { scope, key, requestSha256 } = input;
  assertInputs(scope, key, requestSha256);
  const ttlHours = Math.min(Math.max(Math.trunc(input.ttlHours ?? 24), 1), 24 * 7);

  // Inserts, or takes over an expired row; returns a row only when this call now owns the key.
  const claimed = await tx
    .insert(idempotencyKeys)
    .values({
      scope,
      key,
      requestSha256,
      state: "in_progress",
      expiresAt: sql`now() + make_interval(hours => ${ttlHours})`,
    })
    .onConflictDoUpdate({
      target: [idempotencyKeys.scope, idempotencyKeys.key],
      set: {
        requestSha256,
        state: "in_progress",
        responseStatus: null,
        responseBody: null,
        createdAt: sql`now()`,
        expiresAt: sql`now() + make_interval(hours => ${ttlHours})`,
      },
      setWhere: lte(idempotencyKeys.expiresAt, sql`now()`),
    })
    .returning({ scope: idempotencyKeys.scope });
  if (claimed.length > 0) return { kind: "new" };

  const rows = await tx
    .select({
      requestSha256: idempotencyKeys.requestSha256,
      state: idempotencyKeys.state,
      responseStatus: idempotencyKeys.responseStatus,
      responseBody: idempotencyKeys.responseBody,
    })
    .from(idempotencyKeys)
    .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)))
    .limit(1);
  const existing = rows[0];
  if (!existing) {
    // Deleted between the two statements (cleanup job). Treat as a transient clash.
    throw new AppError("CONFLICT", { retryAfter: "2" });
  }
  if (existing.requestSha256 !== requestSha256) throw new AppError("IDEMPOTENCY_MISMATCH");
  if (existing.state === "completed" && existing.responseStatus !== null) {
    return { kind: "replay", status: existing.responseStatus, body: existing.responseBody };
  }
  throw new AppError("CONFLICT", { retryAfter: "2" });
}

/** Records the response against a key this transaction claimed with `begin`. Keep `body` free of personal data. */
export async function complete(
  tx: Tx,
  input: { scope: IdempotencyScope; key: string; status: number; body: unknown },
): Promise<void> {
  assertInputs(input.scope, input.key);
  const updated = await tx
    .update(idempotencyKeys)
    .set({ state: "completed", responseStatus: input.status, responseBody: input.body })
    .where(
      and(
        eq(idempotencyKeys.scope, input.scope),
        eq(idempotencyKeys.key, input.key),
        eq(idempotencyKeys.state, "in_progress"),
      ),
    )
    .returning({ scope: idempotencyKeys.scope });
  if (updated.length === 0) throw new Error("idempotency key was not in progress in this transaction");
}
