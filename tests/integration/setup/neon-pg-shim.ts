/**
 * Stand-in for @neondatabase/serverless in the integration project only.
 *
 * The app talks to Neon over WebSockets, which a plain Postgres container does not speak. Neon's `Pool` is a
 * fork of node-postgres' `Pool`, so the same class from `pg` carries the same queries over a normal TCP
 * connection. Everything above the transport (server/db/client.ts, drizzle, withTx, the queries, the roles,
 * RLS) is the real code. `neonConfig` is a plain object so `neonConfig.webSocketConstructor = ws` is harmless.
 */
import pg from "pg";

export const Pool = pg.Pool;
export const types = pg.types;
export const neonConfig: Record<string, unknown> = {};
