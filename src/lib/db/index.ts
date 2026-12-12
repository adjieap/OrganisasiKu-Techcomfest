import "server-only";
import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { parseDatabaseEnv } from "@/lib/env";
import * as schema from "./schema";

export type DatabaseClient = NeonDatabase<typeof schema>;
export type DatabaseTransaction = Parameters<
  Parameters<DatabaseClient["transaction"]>[0]
>[0];

export interface ManagedDatabaseHandle {
  readonly db: DatabaseClient;
  readonly pool: Pool;
  readonly connectionString: string;
}

declare global {
  var __organisasikuDbHandle: ManagedDatabaseHandle | undefined;
}

let cachedProdHandle: ManagedDatabaseHandle | undefined;

/**
 * Pure database handle factory using Neon's WebSocket Pool (`drizzle-orm/neon-serverless`).
 *
 * Runtime notes & limitations:
 * - Requires Node.js 22+ (uses global native WebSocket without needing `ws`).
 * - Supports interactive ACID transactions (`db.transaction`) and transaction-local
 *   PostgreSQL RLS (`set_config(..., true)` / `SET LOCAL`).
 * - Limitation: `@neondatabase/serverless` Pool communicates over Neon's WebSocket
 *   proxy (`wss://`), not direct raw TCP 5432 to a local vanilla PostgreSQL server
 *   unless paired with Neon Local / WebSocket proxy.
 * - Callers using `createDbHandle()` directly own calling `handle.pool.end()`.
 */
export function createDbHandle(
  databaseUrl: string,
  nodeEnv: "development" | "test" | "production" = "development"
): ManagedDatabaseHandle {
  const { DATABASE_URL } = parseDatabaseEnv({
    DATABASE_URL: databaseUrl,
    NODE_ENV: nodeEnv,
  });
  const pool = new Pool({ connectionString: DATABASE_URL });
  const db = drizzle({ client: pool, schema });
  return { db, pool, connectionString: DATABASE_URL };
}

/**
 * Lazily initializes and caches a singleton Neon Serverless Pool client.
 * Does NOT open any database connection during module import or `next build`.
 * If `DATABASE_URL` changes at runtime, the displaced pool is explicitly ended
 * to prevent orphaned Pool handles.
 */
export function getDb(): DatabaseClient {
  const env = parseDatabaseEnv();
  const isDev = env.NODE_ENV === "development";
  const existing = isDev ? globalThis.__organisasikuDbHandle : cachedProdHandle;

  if (existing && existing.connectionString === env.DATABASE_URL) {
    return existing.db;
  }

  if (existing) {
    void existing.pool.end().catch(() => undefined);
  }

  const handle = createDbHandle(env.DATABASE_URL, env.NODE_ENV);
  if (isDev) {
    globalThis.__organisasikuDbHandle = handle;
  } else {
    cachedProdHandle = handle;
  }
  return handle.db;
}

/**
 * Executes an interactive SQL transaction using the provided or singleton database client.
 */
export async function withTransaction<T>(
  operation: (tx: DatabaseTransaction) => Promise<T>,
  db: DatabaseClient = getDb()
): Promise<T> {
  return db.transaction(async (tx) => operation(tx));
}

/**
 * Cleanly terminates and clears every cached database pool (for tests and graceful
 * shutdown). Attempts to close every managed pool even if one close rejects.
 */
export async function closeDb(): Promise<void> {
  const handles = new Set<ManagedDatabaseHandle>();
  if (globalThis.__organisasikuDbHandle) {
    handles.add(globalThis.__organisasikuDbHandle);
    globalThis.__organisasikuDbHandle = undefined;
  }
  if (cachedProdHandle) {
    handles.add(cachedProdHandle);
    cachedProdHandle = undefined;
  }

  const results = await Promise.allSettled(
    Array.from(handles, (handle) => handle.pool.end())
  );
  const failures = results.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected"
  );
  if (failures.length > 0) {
    throw new AggregateError(
      failures.map((f) => f.reason),
      `Failed to close ${failures.length} database pool(s).`
    );
  }
}
