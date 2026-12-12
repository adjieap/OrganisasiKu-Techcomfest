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

  it("exports Better Auth and Workspace tables with synchronized SQL migrations and indexes", () => {
    expect(getTableName(schema.user)).toBe("user");
    expect(getTableName(schema.session)).toBe("session");
    expect(getTableName(schema.account)).toBe("account");
    expect(getTableName(schema.verification)).toBe("verification");
    expect(getTableName(schema.workspace)).toBe("workspace");
    expect(getTableName(schema.workspaceMember)).toBe("workspace_member");

    const drizzleDir = path.resolve(process.cwd(), "drizzle");
    const sqlFiles = fs
      .readdirSync(drizzleDir)
      .filter((file) => file.endsWith(".sql"))
      .sort();
    expect(sqlFiles).toHaveLength(2);
    expect(sqlFiles[0]).toMatch(/^0000_.*\.sql$/);
    expect(sqlFiles[1]).toMatch(/^0001_.*\.sql$/);

    const authMigrationSql = fs.readFileSync(
      path.join(drizzleDir, sqlFiles[0]!),
      "utf8"
    );
    expect(authMigrationSql).toContain('CREATE TABLE "user"');
    expect(authMigrationSql).toContain('CREATE TABLE "session"');
    expect(authMigrationSql).toContain('CREATE TABLE "account"');
    expect(authMigrationSql).toContain('CREATE TABLE "verification"');
    expect(authMigrationSql).toContain('CREATE INDEX "session_user_id_idx"');
    expect(authMigrationSql).toContain('CREATE INDEX "account_user_id_idx"');
    expect(authMigrationSql).toContain('CREATE INDEX "account_provider_account_idx"');
    expect(authMigrationSql).toContain('CREATE INDEX "verification_identifier_idx"');

    const workspaceMigrationSql = fs.readFileSync(
      path.join(drizzleDir, sqlFiles[1]!),
      "utf8"
    );
    expect(workspaceMigrationSql).toContain(
      `CREATE TYPE "public"."workspace_role" AS ENUM('admin_ketua_organisasi', 'anggota_internal', 'ketua_panitia_independen')`
    );
    expect(workspaceMigrationSql).not.toContain("ketua_panitia'");
    expect(workspaceMigrationSql).not.toContain("koordinator_divisi");
    expect(workspaceMigrationSql).not.toContain("panitia_eksternal");
    expect(workspaceMigrationSql).toContain('CREATE TYPE "public"."membership_status"');
    expect(workspaceMigrationSql).toContain('CREATE TYPE "public"."workspace_mode"');
    expect(workspaceMigrationSql).toContain('CREATE TABLE "workspace"');
    expect(workspaceMigrationSql).toContain('CREATE TABLE "workspace_member"');
    expect(workspaceMigrationSql).toContain('"role" "workspace_role" NOT NULL');
    expect(workspaceMigrationSql).toContain('CONSTRAINT "workspace_slug_unique" UNIQUE("slug")');
    expect(workspaceMigrationSql).toContain('CREATE UNIQUE INDEX "workspace_member_workspace_user_uidx"');
    expect(workspaceMigrationSql).toContain('CREATE INDEX "workspace_member_user_status_idx"');
    expect(workspaceMigrationSql).toContain('CREATE INDEX "workspace_member_workspace_status_idx"');
  });
});
