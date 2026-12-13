import { randomBytes } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

export interface PostgresHarness {
  urls: { owner: string; app: string; auth: string };
  stop: () => Promise<void>;
}

// Tag for the reader, digest for the guarantee: CI always runs the exact image that was tested.
const POSTGRES_IMAGE = "postgres:17-alpine@sha256:69bacad2d537e24ac7f3e54cf875c3f0c2e8a985a40db3f63d27ab777748cd67";
const DB = "savriol";

function url(c: StartedPostgreSqlContainer, user: string, password: string): string {
  return `postgresql://${user}:${encodeURIComponent(password)}@${c.getHost()}:${c.getPort()}/${DB}`;
}

export async function startPostgres(): Promise<PostgresHarness> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  const pw = { owner: randomBytes(16).toString("hex"), app: randomBytes(16).toString("hex"), auth: randomBytes(16).toString("hex") };

  // Superuser connection: role/database provisioning ONLY. Closed before any test runs.
  const admin = new Client({ connectionString: container.getConnectionUri() });
  await admin.connect();
  try {
    await admin.query(`create role savriol_owner login createrole bypassrls password '${pw.owner}'`);
    await admin.query(`create database ${DB} owner savriol_owner`);
    await admin.query(`revoke all on database ${DB} from public`);
    for (const role of ["savriol_app", "savriol_auth"] as const) {
      await admin.query(`create role ${role} login nobypassrls nosuperuser nocreatedb nocreaterole password '${pw[role === "savriol_app" ? "app" : "auth"]}'`);
      await admin.query(`grant connect on database ${DB} to ${role}`);
      // Like a Neon owner: the migrations (0003) create the group roles and grant them to these logins.
      await admin.query(`grant ${role} to savriol_owner with admin option`);
    }
  } finally {
    await admin.end();
  }

  const urls = {
    owner: url(container, "savriol_owner", pw.owner),
    app: url(container, "savriol_app", pw.app),
    auth: url(container, "savriol_auth", pw.auth),
  };
  // Same migrator and folder as scripts/db-migrate.ts, run as the owner role.
  const pool = new Pool({ connectionString: urls.owner, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  } finally {
    await pool.end();
  }

  return { urls, stop: async () => {
      await container.stop();
    },
  };
}
