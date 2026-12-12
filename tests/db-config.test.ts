import fs from "node:fs";
import path from "node:path";
import { Pool } from "@neondatabase/serverless";
import { getTableName } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closeDb,
  createDbHandle,
  getDb,
  withTransaction,
  type DatabaseClient,
} from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { ConfigurationError } from "@/lib/errors/app-error";

const TEST_NEON_URL_A =
  "postgresql://user:pass@ep-test-a-pooler.ap-southeast-1.aws.neon.tech/organisasiku?sslmode=require";
const TEST_NEON_URL_B =
  "postgresql://user:pass@ep-test-b-pooler.ap-southeast-1.aws.neon.tech/organisasiku?sslmode=require";

describe("Database foundation (Neon Serverless Pool + Drizzle)", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await closeDb().catch(() => undefined);
    vi.unstubAllEnvs();
  });

  it("rejects missing or malformed database URLs before initializing Pool", () => {
    expect(() => createDbHandle("")).toThrow(ConfigurationError);
    expect(() => createDbHandle("postgresql://")).toThrow(ConfigurationError);
    expect(() => createDbHandle("https://not-postgres.example")).toThrow(
      ConfigurationError
    );
  });

  it("lazily caches singleton database client via getDb and closes displaced pool on URL change", async () => {
    const endSpy = vi.spyOn(Pool.prototype, "end").mockResolvedValue(undefined);
    vi.stubEnv("DATABASE_URL", TEST_NEON_URL_A);
    vi.stubEnv("NODE_ENV", "test");

    const db1 = getDb();
    const db2 = getDb();
    expect(db1).toBe(db2);
    expect(typeof db1.transaction).toBe("function");

    // Rotating DATABASE_URL should end the displaced pool and allocate a new client
    vi.stubEnv("DATABASE_URL", TEST_NEON_URL_B);
    const db3 = getDb();
    expect(db3).not.toBe(db1);
    expect(endSpy).toHaveBeenCalledTimes(1);

    await closeDb();
    expect(endSpy).toHaveBeenCalledTimes(2);
  });

  it("attempts to close every managed pool in closeDb even when one close fails", async () => {
    const endSpy = vi
      .spyOn(Pool.prototype, "end")
      .mockRejectedValueOnce(new Error("dev pool close failure"))
      .mockResolvedValueOnce(undefined);

    vi.stubEnv("DATABASE_URL", TEST_NEON_URL_A);
    vi.stubEnv("NODE_ENV", "development");
    getDb();

    vi.stubEnv("NODE_ENV", "test");
    getDb();

    await expect(closeDb()).rejects.toThrow(/Failed to close 1 database pool/);
    expect(endSpy).toHaveBeenCalledTimes(2);
  });

  it("delegates interactive transactions cleanly through withTransaction", async () => {
    const mockTx = { marker: "tx-instance" };
    const transactionSpy = vi.fn(
      async (callback: (tx: unknown) => Promise<unknown>) => callback(mockTx)
    );
    const fakeDb = { transaction: transactionSpy } as unknown as DatabaseClient;

    const result = await withTransaction(async (tx) => {
      expect(tx).toBe(mockTx);
      return "committed";
    }, fakeDb);

    expect(result).toBe("committed");
    expect(transactionSpy).toHaveBeenCalledTimes(1);
  });

  it("exports Better Auth core tables and synchronized SQL migration with indexes", () => {
    expect(getTableName(schema.user)).toBe("user");
    expect(getTableName(schema.session)).toBe("session");
    expect(getTableName(schema.account)).toBe("account");
    expect(getTableName(schema.verification)).toBe("verification");

    const drizzleDir = path.resolve(process.cwd(), "drizzle");
    const sqlFiles = fs.readdirSync(drizzleDir).filter((file) => file.endsWith(".sql"));
    expect(sqlFiles).toHaveLength(1);
    expect(sqlFiles[0]).toMatch(/^0000_.*\.sql$/);

    const migrationSql = fs.readFileSync(path.join(drizzleDir, sqlFiles[0]!), "utf8");
    expect(migrationSql).toContain('CREATE TABLE "user"');
    expect(migrationSql).toContain('CREATE TABLE "session"');
    expect(migrationSql).toContain('CREATE TABLE "account"');
    expect(migrationSql).toContain('CREATE TABLE "verification"');
    expect(migrationSql).toContain('CREATE INDEX "session_user_id_idx"');
    expect(migrationSql).toContain('CREATE INDEX "account_user_id_idx"');
    expect(migrationSql).toContain('CREATE INDEX "account_provider_account_idx"');
    expect(migrationSql).toContain('CREATE INDEX "verification_identifier_idx"');
  });
});
