import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { parseDatabaseEnv } from "@/lib/env";
import * as schema from "./schema";

export type DatabaseClient = NeonHttpDatabase<typeof schema>;

/**
 * Pure database client factory for explicit dependency injection and testing.
 * Uses Neon's stateless HTTP driver to avoid persistent module-scope connection pools.
 */
export function createDb(databaseUrl: string): DatabaseClient {
  const { DATABASE_URL } = parseDatabaseEnv({ DATABASE_URL: databaseUrl });
  const sql = neon(DATABASE_URL);
  return drizzle({ client: sql, schema });
}

/**
 * Lazily creates a Neon HTTP Drizzle client after validating environment variables.
 * Never opens a persistent connection pool at module import time.
 */
export function getDb(): DatabaseClient {
  const { DATABASE_URL } = parseDatabaseEnv();
  return createDb(DATABASE_URL);
}
