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
import {
  ACTIVITY_STATUSES,
  DOCUMENT_CATEGORIES,
  DOCUMENT_VISIBILITIES,
  EDITABLE_ACTIVITY_STATUSES,
  INVITATION_STATUSES,
  TASK_STATUSES,
  isActivityStatus,
  isDocumentCategory,
  isDocumentVisibility,
  isEditableActivityStatus,
  isInvitationStatus,
  isTaskStatus,
} from "@/types/domain";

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

  it("exports Better Auth, Workspace, and Activity tables with synchronized SQL migrations and indexes", () => {
    expect(getTableName(schema.user)).toBe("user");
    expect(getTableName(schema.session)).toBe("session");
    expect(getTableName(schema.account)).toBe("account");
    expect(getTableName(schema.verification)).toBe("verification");
    expect(getTableName(schema.workspace)).toBe("workspace");
    expect(getTableName(schema.workspaceMember)).toBe("workspace_member");
    expect(getTableName(schema.activity)).toBe("activity");
    expect(getTableName(schema.workspaceInvitation)).toBe("workspace_invitation");
    expect(getTableName(schema.activityDivision)).toBe("activity_division");
    expect(getTableName(schema.activityTask)).toBe("activity_task");
    expect(getTableName(schema.activityDocument)).toBe("activity_document");

    expect(DOCUMENT_CATEGORIES).toEqual(["proposal", "surat", "notulen", "lpj"]);
    expect(isDocumentCategory("lpj")).toBe(true);
    expect(isDocumentCategory("invoice")).toBe(false);
    expect(DOCUMENT_VISIBILITIES).toEqual([
      "all_committee",
      "internal_only",
      "admin_only",
    ]);
    expect(isDocumentVisibility("admin_only")).toBe(true);
    expect(isDocumentVisibility("public")).toBe(false);

    expect(TASK_STATUSES).toEqual(["todo", "in_progress", "done", "cancelled"]);
    expect(isTaskStatus("in_progress")).toBe(true);
    expect(isTaskStatus("archived")).toBe(false);

    expect(INVITATION_STATUSES).toEqual([
      "pending",
      "accepted",
      "revoked",
      "expired",
    ]);
    expect(isInvitationStatus("pending")).toBe(true);
    expect(isInvitationStatus("unknown")).toBe(false);

    expect(ACTIVITY_STATUSES).toEqual([
      "planned",
      "active",
      "completed",
      "archived",
    ]);
    expect(EDITABLE_ACTIVITY_STATUSES).toEqual([
      "planned",
      "active",
      "completed",
    ]);
    expect(isActivityStatus("archived")).toBe(true);
    expect(isEditableActivityStatus("archived")).toBe(false);
    expect(isEditableActivityStatus("active")).toBe(true);
    expect(isActivityStatus("unknown")).toBe(false);

    const drizzleDir = path.resolve(process.cwd(), "drizzle");
    const sqlFiles = fs
      .readdirSync(drizzleDir)
      .filter((file) => file.endsWith(".sql"))
      .sort();
    expect(sqlFiles).toHaveLength(6);
    expect(sqlFiles[0]).toMatch(/^0000_.*\.sql$/);
    expect(sqlFiles[1]).toMatch(/^0001_.*\.sql$/);
    expect(sqlFiles[2]).toMatch(/^0002_.*\.sql$/);
    expect(sqlFiles[3]).toMatch(/^0003_.*\.sql$/);
    expect(sqlFiles[4]).toMatch(/^0004_.*\.sql$/);
    expect(sqlFiles[5]).toMatch(/^0005_.*\.sql$/);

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

    const activityMigrationSql = fs.readFileSync(
      path.join(drizzleDir, sqlFiles[2]!),
      "utf8"
    );
    expect(activityMigrationSql).toContain(
      `CREATE TYPE "public"."activity_status" AS ENUM('planned', 'active', 'completed', 'archived')`
    );
    expect(activityMigrationSql).toContain('CREATE TABLE "activity"');
    expect(activityMigrationSql).toContain('"start_date" date NOT NULL');
    expect(activityMigrationSql).toContain('"end_date" date NOT NULL');
    expect(activityMigrationSql).toContain('"chair_name" text NOT NULL');
    expect(activityMigrationSql).toContain('"archived_at" timestamp with time zone');
    expect(activityMigrationSql).toContain('CONSTRAINT "activity_date_range_check"');
    expect(activityMigrationSql).toContain('CONSTRAINT "activity_archive_state_check"');
    expect(activityMigrationSql).toContain('CONSTRAINT "activity_required_text_check"');
    expect(activityMigrationSql).toContain(
      'FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade'
    );
    expect(activityMigrationSql).toContain(
      'FOREIGN KEY ("archived_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null'
    );
    expect(activityMigrationSql).toContain(
      'FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict'
    );
    expect(activityMigrationSql).toContain('CREATE INDEX "activity_workspace_status_idx"');
    expect(activityMigrationSql).toContain('CREATE INDEX "activity_workspace_period_idx"');
    expect(activityMigrationSql).toContain('CREATE INDEX "activity_workspace_created_at_idx"');
    expect(activityMigrationSql).toContain('CREATE INDEX "activity_created_by_idx"');

    const invitationMigrationSql = fs.readFileSync(
      path.join(drizzleDir, sqlFiles[3]!),
      "utf8"
    );
    expect(invitationMigrationSql).toContain(
      `CREATE TYPE "public"."workspace_invitation_status" AS ENUM('pending', 'accepted', 'revoked', 'expired')`
    );
    expect(invitationMigrationSql).toContain('CREATE TABLE "workspace_invitation"');
    expect(invitationMigrationSql).toContain('"role" "workspace_role" NOT NULL');
    expect(invitationMigrationSql).toContain(
      'CONSTRAINT "workspace_invitation_token_hash_unique" UNIQUE("token_hash")'
    );
    expect(invitationMigrationSql).toContain(
      'CONSTRAINT "workspace_invitation_email_check"'
    );
    expect(invitationMigrationSql).toContain(
      'CONSTRAINT "workspace_invitation_status_consistency_check"'
    );
    expect(invitationMigrationSql).toContain(
      'CREATE UNIQUE INDEX "workspace_invitation_pending_workspace_email_uidx"'
    );
    expect(invitationMigrationSql).toContain(
      'FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade'
    );
    expect(invitationMigrationSql).toContain(
      'FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict'
    );
    expect(invitationMigrationSql).toContain(
      'FOREIGN KEY ("accepted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null'
    );

    const taskMigrationSql = fs.readFileSync(
      path.join(drizzleDir, sqlFiles[4]!),
      "utf8"
    );
    expect(taskMigrationSql).toContain(
      `CREATE TYPE "public"."task_status" AS ENUM('todo', 'in_progress', 'done', 'cancelled')`
    );
    expect(taskMigrationSql).toContain('CREATE TABLE "activity_division"');
    expect(taskMigrationSql).toContain('CREATE TABLE "activity_task"');
    expect(taskMigrationSql).toContain('CONSTRAINT "activity_division_name_check"');
    expect(taskMigrationSql).toContain('CONSTRAINT "activity_task_required_text_check"');
    expect(taskMigrationSql).toContain('CONSTRAINT "activity_task_completion_state_check"');
    expect(taskMigrationSql).toContain(
      'CREATE UNIQUE INDEX "activity_division_activity_name_uidx"'
    );
    expect(taskMigrationSql).toContain(
      'CREATE INDEX "activity_task_workspace_status_due_idx"'
    );

    const documentMigrationSql = fs.readFileSync(
      path.join(drizzleDir, sqlFiles[5]!),
      "utf8"
    );
    expect(documentMigrationSql).toContain(
      `CREATE TYPE "public"."document_category" AS ENUM('proposal', 'surat', 'notulen', 'lpj')`
    );
    expect(documentMigrationSql).toContain(
      `CREATE TYPE "public"."document_visibility" AS ENUM('all_committee', 'internal_only', 'admin_only')`
    );
    expect(documentMigrationSql).toContain('CREATE TABLE "activity_document"');
    expect(documentMigrationSql).toContain(
      'CONSTRAINT "activity_document_title_check"'
    );
    expect(documentMigrationSql).toContain(
      'CONSTRAINT "activity_document_url_scheme_check"'
    );
    expect(documentMigrationSql).toContain(
      'FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade'
    );
    expect(documentMigrationSql).toContain(
      'FOREIGN KEY ("activity_id") REFERENCES "public"."activity"("id") ON DELETE cascade'
    );
    expect(documentMigrationSql).toContain(
      'FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict'
    );
    expect(documentMigrationSql).toContain(
      'CREATE INDEX "activity_document_workspace_activity_idx"'
    );
    expect(documentMigrationSql).toContain(
      'CREATE INDEX "activity_document_workspace_category_idx"'
    );
    expect(documentMigrationSql).toContain(
      'CREATE INDEX "activity_document_workspace_visibility_idx"'
    );
    expect(documentMigrationSql).toContain(
      'CREATE INDEX "activity_document_created_by_idx"'
    );
  });
});
