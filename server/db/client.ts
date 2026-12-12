import "server-only";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import ws from "ws";
import { getEnv } from "@/env";
import * as schema from "./schema";

/**
 * The one place that creates database connections.
 *
 * Two pools, two login roles (see the access model in docs/backend):
 *   appPool  -> DATABASE_URL       (pooled, savriol_app)   the app runtime. That role has no table
 *                                  privileges of its own; every query switches to a group role
 *                                  inside a transaction (server/db/tx.ts).
 *   authPool -> DATABASE_URL_AUTH  (pooled, savriol_auth)  Better Auth only.
 * DATABASE_URL_MIGRATE (the owner role) is never read at runtime; only the migration scripts use it.
 */

// Node needs a WebSocket implementation for the Neon driver.
neonConfig.webSocketConstructor = ws;

/**
 * Pools live on globalThis, so a development hot reload re-evaluates this module without opening a
 * second set of connections.
 */
const POOLS = Symbol.for("savriol.db.pools");
type PoolStore = { app?: Pool; auth?: Pool };
const globals = globalThis as unknown as Record<symbol, PoolStore | undefined>;
const pools: PoolStore = (globals[POOLS] ??= {});

function pool(kind: keyof PoolStore, connectionString: string): Pool {
  const existing = pools[kind];
  if (existing) return existing;

  const created = new Pool({ connectionString, max: 5 });
  // Neon or the pooler can drop an idle connection at any time. Without a listener, the pool's
  // "error" event would crash the process. Log the code only: driver messages can name hosts and users.
  created.on("error", (error: Error & { code?: string }) => {
    console.warn(`db_pool_error pool=${kind} code=${error.code ?? error.name}`);
  });
  pools[kind] = created;
  return created;
}

// Better Auth's tables get their own module (schema/auth.ts) when they are defined. Until then the
// empty barrel stands in, so that is the only line that changes.
const authSchema = schema;

/**
 * Do not import this. It runs queries as the login role, which has no privileges by design. Use
 * withTx() or appDbForHealth() from "@/server/db/tx". ESLint rejects any other importer.
 */
export const appDb = drizzle(pool("app", getEnv().DATABASE_URL), { schema });

/** Better Auth's database (login role savriol_auth, auth tables only). */
export const authDb = drizzle(pool("auth", getEnv().DATABASE_URL_AUTH), { schema: authSchema });
