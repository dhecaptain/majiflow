import { resolve4 } from "node:dns/promises";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { reportFailure } from "@/lib/monitoring";
import * as schema from "@/lib/server/db/schema";

function databaseUrl(): string {
  const value = process.env.DATABASE_URL?.trim();
  if (!value) {
    throw new Error("DATABASE_URL is required to use the database.");
  }
  return value;
}

/**
 * Connections per server instance. Serverless platforms run many instances at
 * once, so keep this small and point DATABASE_URL at the provider's pooled
 * endpoint (Neon: the "-pooler" host).
 */
function poolSize(): number {
  const configured = Number(process.env.MF_DB_POOL_MAX);
  return Number.isInteger(configured) && configured > 0 ? configured : 5;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Plain-text connections are allowed only for a database on this machine that
 * explicitly asks for it (`sslmode=disable`), e.g. a local dev container.
 * Every other database keeps certificate-verified TLS.
 */
export function isLocalPlaintextDatabase(connectionUrl: URL): boolean {
  return LOOPBACK_HOSTS.has(connectionUrl.hostname) && connectionUrl.searchParams.get("sslmode") === "disable";
}

async function initializeDatabase() {
  const connectionUrl = new URL(databaseUrl());
  if (isLocalPlaintextDatabase(connectionUrl)) {
    const pool = new Pool({ connectionString: connectionUrl.toString(), ssl: false, max: poolSize() });
    return { db: drizzle(pool, { schema }), pool };
  }
  const [ipv4Host] = await resolve4(connectionUrl.hostname);
  if (!ipv4Host) {
    throw new Error("DATABASE_URL hostname has no IPv4 address.");
  }

  const ipv4ConnectionUrl = new URL(connectionUrl);
  ipv4ConnectionUrl.hostname = ipv4Host;
  // pg gives URL sslmode precedence over programmatic TLS options. Remove only
  // that option so the explicit certificate-verified configuration is authoritative;
  // all other DATABASE_URL options remain intact.
  ipv4ConnectionUrl.searchParams.delete("sslmode");

  const pool = new Pool({
    connectionString: ipv4ConnectionUrl.toString(),
    max: poolSize(),
    ssl: {
      rejectUnauthorized: true,
      servername: connectionUrl.hostname,
    },
  });

  pool.on("error", (error: NodeJS.ErrnoException) => {
    void reportFailure("store", "Database pool idle connection error.", {
      code: error.code ?? "UNKNOWN",
      name: error.name,
    });
  });

  return { db: drizzle(pool, { schema }), pool };
}

type Database = Awaited<ReturnType<typeof initializeDatabase>>;

/** True inside a Cloudflare Worker (production on Cloudflare, or `pnpm preview`). */
function isCloudflareWorker(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

/**
 * Workers cannot reuse a socket opened by another request, so a Worker gets a
 * fresh connection per request, cached on that request's execution context.
 * With a `HYPERDRIVE` binding the pooled Hyperdrive endpoint is used through
 * `pg`; otherwise Neon's WebSocket driver connects to DATABASE_URL directly.
 * Both support interactive transactions.
 */
const workerDatabases = new WeakMap<object, Promise<Database>>();

async function initializeWorkerDatabase(): Promise<Database> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext();
  const hyperdrive = (env as { HYPERDRIVE?: { connectionString: string } }).HYPERDRIVE;
  if (hyperdrive) {
    const pool = new Pool({ connectionString: hyperdrive.connectionString, max: 1 });
    return { db: drizzle(pool, { schema }), pool };
  }
  const [{ Pool: NeonPool }, { drizzle: drizzleNeon }] = await Promise.all([
    import("@neondatabase/serverless"),
    import("drizzle-orm/neon-serverless"),
  ]);
  const pool = new NeonPool({ connectionString: databaseUrl(), max: 1 });
  // Same query API as node-postgres; cast so callers keep a single type.
  return { db: drizzleNeon(pool, { schema }) as unknown as Database["db"], pool: pool as unknown as Pool };
}

let databasePromise: Promise<Database> | null = null;

export async function getDatabase(): Promise<Database> {
  if (isCloudflareWorker()) {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { ctx } = getCloudflareContext();
    let database = workerDatabases.get(ctx);
    if (!database) {
      database = initializeWorkerDatabase();
      workerDatabases.set(ctx, database);
    }
    return database;
  }
  if (!databasePromise) {
    databasePromise = initializeDatabase().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}
