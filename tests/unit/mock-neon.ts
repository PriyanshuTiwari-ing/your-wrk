/**
 * Stand-in for @neondatabase/serverless, swapped in by hooks.mjs. It re-exports the real package
 * (so drizzle still gets the real `types` and `neonConfig`) and replaces only `Pool` with a recorder.
 * The real server/db/client.ts, drizzle and server/db/tx.ts all run on top of it, so a test sees
 * the exact SQL and parameters that would go over the wire, with no database.
 */
import { EventEmitter } from "node:events";

export * from "@neondatabase/serverless";

export type RecordedQuery = { client: string; text: string; values: unknown[] };

export const fake = {
  pools: [] as Pool[],
  queries: [] as RecordedQuery[],
  /** Ids of connections returned to the pool. */
  released: [] as string[],
  /** Throw for queries whose text matches. */
  failOn: undefined as RegExp | undefined,
  /** Delay every query, to interleave concurrent transactions. */
  delayMs: 0,
};

export function resetFake(): void {
  fake.queries.length = 0;
  fake.released.length = 0;
  fake.failOn = undefined;
  fake.delayMs = 0;
}

type QueryConfig = string | { text: string; values?: unknown[] };

async function record(client: string, config: QueryConfig, values?: unknown[]) {
  const text = typeof config === "string" ? config : config.text;
  fake.queries.push({ client, text, values: values ?? (typeof config === "string" ? [] : (config.values ?? [])) });
  if (fake.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, fake.delayMs));
  if (fake.failOn?.test(text)) throw new Error(`fake database failure for: ${text.slice(0, 40)}`);
  return { rows: [], rowCount: 0, command: "", fields: [] };
}

let nextClient = 0;

class FakeClient {
  readonly id = `c${String(++nextClient)}`;

  query(config: QueryConfig, values?: unknown[]) {
    return record(this.id, config, values);
  }

  release(): void {
    fake.released.push(this.id);
  }
}

export class Pool extends EventEmitter {
  readonly config: { connectionString?: string; max?: number };

  constructor(config: { connectionString?: string; max?: number }) {
    super();
    this.config = config;
    fake.pools.push(this);
  }

  connect(): Promise<FakeClient> {
    return Promise.resolve(new FakeClient());
  }

  /** Used when a query runs on the pool itself, outside a transaction. */
  query(config: QueryConfig, values?: unknown[]) {
    return record("pool", config, values);
  }

  end(): Promise<void> {
    return Promise.resolve();
  }
}
