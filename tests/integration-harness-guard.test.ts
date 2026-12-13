import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { DatabaseClient, ManagedDatabaseHandle } from "@/lib/db";
import { activity } from "@/lib/db/activity-schema";
import { user } from "@/lib/db/auth-schema";
import { activityDocument } from "@/lib/db/document-schema";
import { workspaceInvitation } from "@/lib/db/invitation-schema";
import { activityDivision, activityTask } from "@/lib/db/task-schema";
import { workspace, workspaceMember } from "@/lib/db/workspace-schema";
import {
  createLiveIntegrationContext,
  EXPECTED_INTEGRATION_DB_NAME,
  loadAndAssertLiveIntegrationEnv,
  runIsolatedOriginCheckProbe,
  TestOwnershipTracker,
  validateLiveIntegrationEnv,
} from "./integration/harness";

const VALID_POOLED_URL =
  "postgresql://user:supersecretpass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
const VALID_DIRECT_URL =
  "postgresql://user:supersecretpass@ep-demo.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
const VALID_SECRET = "k9xP2mQ8vL4nR7tW1yB5cF0hJ6sD3zA9qR8";

function baseEnv(
  overrides: Record<string, string | undefined> = {}
): Record<string, string | undefined> {
  return {
    RUN_LIVE_DB_TESTS: "1",
    NODE_ENV: "test",
    DATABASE_URL: VALID_POOLED_URL,
    DATABASE_URL_UNPOOLED: VALID_DIRECT_URL,
    BETTER_AUTH_SECRET: VALID_SECRET,
    BETTER_AUTH_URL: "http://localhost:3000",
    ...overrides,
  };
}

describe("Live integration harness safety guards (offline unit verification)", () => {
  it("fails closed when RUN_LIVE_DB_TESTS gate is missing or not 1 (M-2)", () => {
    expect(() =>
      validateLiveIntegrationEnv(baseEnv({ RUN_LIVE_DB_TESTS: undefined }))
    ).toThrow(/RUN_LIVE_DB_TESTS=1/);

    expect(() =>
      validateLiveIntegrationEnv(baseEnv({ RUN_LIVE_DB_TESTS: "true" }))
    ).toThrow(/RUN_LIVE_DB_TESTS=1/);

    // Invocation-time gate must reject BEFORE dotenv loads .env.local
    const dotenvSpy = vi.fn();
    const fakeEnv: Record<string, string | undefined> = {
      RUN_LIVE_DB_TESTS: undefined,
    };
    expect(() =>
      loadAndAssertLiveIntegrationEnv({
        env: fakeEnv,
        loadLocalDotenv: () => {
          dotenvSpy();
          fakeEnv.RUN_LIVE_DB_TESTS = "1";
        },
      })
    ).toThrow(/before loading \.env\.local/);
    expect(dotenvSpy).not.toHaveBeenCalled();
  });

  it("blocks execution under NODE_ENV=production", () => {
    expect(() =>
      validateLiveIntegrationEnv(baseEnv({ NODE_ENV: "production" }))
    ).toThrow(/NODE_ENV=production/);
  });

  it("enforces immutable neondb target and ignores LIVE_TEST_EXPECTED_DB (H-1)", () => {
    expect(EXPECTED_INTEGRATION_DB_NAME).toBe("neondb");

    expect(() =>
      validateLiveIntegrationEnv(
        baseEnv({
          LIVE_TEST_EXPECTED_DB: "other_prod_db",
          DATABASE_URL:
            "postgresql://user:supersecretpass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/other_prod_db?sslmode=require",
        })
      )
    ).toThrow(/expected database "neondb"/);
  });

  it("enforces strict Neon -pooler first label, sslmode=require, and secret-free errors (H-3)", () => {
    // Non-Neon host rejected
    expect(() =>
      validateLiveIntegrationEnv(
        baseEnv({
          DATABASE_URL:
            "postgresql://user:supersecretpass@localhost:5432/neondb?sslmode=require",
        })
      )
    ).toThrow(/\.neon\.tech/);

    // Direct unpooled Neon host rejected without leaking password
    let unpooledErr: unknown;
    try {
      validateLiveIntegrationEnv(baseEnv({ DATABASE_URL: VALID_DIRECT_URL }));
    } catch (err) {
      unpooledErr = err;
    }
    expect(unpooledErr).toBeInstanceOf(Error);
    expect((unpooledErr as Error).message).toContain("-pooler");
    expect((unpooledErr as Error).message).not.toContain("supersecretpass");

    // Non-first-label `-pooler.` spoof rejected
    expect(() =>
      validateLiveIntegrationEnv(
        baseEnv({
          DATABASE_URL:
            "postgresql://user:supersecretpass@ep-demo.fake-pooler.aws.neon.tech/neondb?sslmode=require",
        })
      )
    ).toThrow(/-pooler/);

    // Missing or disabled sslmode rejected
    expect(() =>
      validateLiveIntegrationEnv(
        baseEnv({
          DATABASE_URL:
            "postgresql://user:supersecretpass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb",
        })
      )
    ).toThrow(/sslmode=require/);

    expect(() =>
      validateLiveIntegrationEnv(
        baseEnv({
          DATABASE_URL:
            "postgresql://user:supersecretpass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=disable",
        })
      )
    ).toThrow(/sslmode=require/);

    // Pooled URL colliding with unpooled URL rejected
    expect(() =>
      validateLiveIntegrationEnv(
        baseEnv({ DATABASE_URL_UNPOOLED: VALID_POOLED_URL })
      )
    ).toThrow(/must not match DATABASE_URL_UNPOOLED/);

    // Valid configuration accepted
    const validated = validateLiveIntegrationEnv(baseEnv());
    expect(validated.expectedDatabaseName).toBe("neondb");
    expect(validated.databaseUrl).toBe(VALID_POOLED_URL);
  });

  it("enforces activity -> workspace_member -> workspace -> user deletion order, exact-ID filtering, and verifies all four tables (H-2 & F.2.4)", async () => {
    const deleteOrder: unknown[] = [];
    const deletePredicates: unknown[] = [];
    const verifiedTables: unknown[] = [];
    const executeSpy = vi.fn();

    const mockDb = {
      execute: executeSpy,
      delete: vi.fn((table: unknown) => {
        deleteOrder.push(table);
        return {
          where: vi.fn(async (predicate: unknown) => {
            deletePredicates.push(predicate);
            return undefined;
          }),
        };
      }),
      select: vi.fn(() => ({
        from: (table: unknown) => {
          verifiedTables.push(table);
          return {
            where: async () => [],
          };
        },
      })),
    } as unknown as DatabaseClient;

    const tracker = new TestOwnershipTracker(mockDb);
    const email = tracker.makeSyntheticEmail("Admin");
    const slug = tracker.makeSyntheticSlug("Org");
    expect(email).toMatch(/^it-[a-f0-9]+-admin-\d+@example\.invalid$/);
    expect(slug).toMatch(/^it-[a-f0-9]+-org-\d+$/);

    expect(() => tracker.trackActivity("   ")).toThrow(/empty activity ID/i);
    expect(() => tracker.trackInvitation("   ")).toThrow(/empty invitation ID/i);
    expect(() => tracker.trackDivision("   ")).toThrow(/empty division ID/i);
    expect(() => tracker.trackTask("   ")).toThrow(/empty task ID/i);
    expect(() => tracker.trackDocument("   ")).toThrow(/empty document ID/i);

    tracker.trackUser("u-1");
    tracker.trackWorkspace("ws-1");
    tracker.trackMembership("m-1");
    expect(tracker.trackActivity("  act-1  ")).toBe("act-1");
    expect(tracker.trackInvitation("  inv-1  ")).toBe("inv-1");
    expect(tracker.trackDivision("  div-1  ")).toBe("div-1");
    expect(tracker.trackTask("  task-1  ")).toBe("task-1");
    expect(tracker.trackDocument("  doc-1  ")).toBe("doc-1");

    expect(tracker.getTrackedCounts()).toEqual({
      documents: 1,
      tasks: 1,
      divisions: 1,
      invitations: 1,
      activities: 1,
      memberships: 1,
      workspaces: 1,
      users: 1,
    });

    await tracker.cleanup();

    expect(deleteOrder).toEqual([
      activityDocument,
      activityTask,
      activityDivision,
      workspaceInvitation,
      activity,
      workspaceMember,
      workspace,
      user,
    ]);
    expect(verifiedTables).toEqual([
      activityDocument,
      activityTask,
      activityDivision,
      workspaceInvitation,
      activity,
      workspaceMember,
      workspace,
      user,
    ]);
    expect(deletePredicates).toHaveLength(8);
    expect(deletePredicates.every((p) => p !== undefined)).toBe(true);
    expect(executeSpy).not.toHaveBeenCalled();
    expect(tracker.getTrackedCounts()).toEqual({
      documents: 0,
      tasks: 0,
      divisions: 0,
      invitations: 0,
      activities: 0,
      memberships: 0,
      workspaces: 0,
      users: 0,
    });

    // Idempotent second cleanup performs zero database operations
    await tracker.cleanup();
    expect(deleteOrder).toHaveLength(8);
    expect(verifiedTables).toHaveLength(8);
  });

  it("retains surviving or unverified activity/workspace/member/user IDs for retry and succeeds when retry clears them (H-2 & F.2.4)", async () => {
    let attempt = 0;

    const leakyDb = {
      delete: vi.fn((table: unknown) => ({
        where: vi.fn(async () => {
          if (attempt === 1 && (table === activity || table === workspace)) {
            throw new Error(`Transient delete timeout on ${String(table)}`);
          }
        }),
      })),
      select: vi.fn(() => ({
        from: (table: unknown) => ({
          where: async () => {
            if (attempt === 2) {
              return [];
            }
            if (table === activity) {
              return [{ id: "act-stuck" }];
            }
            if (table === workspaceMember) {
              return [{ id: "m-stuck" }];
            }
            if (table === workspace) {
              throw new Error("Verification query timeout on workspace");
            }
            if (table === user) {
              return [{ id: "u-stuck" }];
            }
            return [];
          },
        }),
      })),
    } as unknown as DatabaseClient;

    const tracker = new TestOwnershipTracker(leakyDb);
    tracker.trackActivity("act-stuck");
    tracker.trackActivity("act-cleared");
    tracker.trackMembership("m-stuck");
    tracker.trackWorkspace("ws-stuck");
    tracker.trackUser("u-stuck");

    attempt = 1;
    let caught: unknown;
    try {
      await tracker.cleanup();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AggregateError);
    const agg = caught as AggregateError;
    // Expect 6 distinct errors: act delete failure + ws delete failure + act remaining + m remaining + ws verify timeout + u remaining
    expect(agg.errors).toHaveLength(6);
    // Verified-absent act-cleared was removed, while all surviving/unverified IDs stay tracked for retry
    expect(tracker.getTrackedCounts()).toEqual({
      documents: 0,
      tasks: 0,
      divisions: 0,
      invitations: 0,
      activities: 1,
      memberships: 1,
      workspaces: 1,
      users: 1,
    });

    // Retry clears every retained ID once transient failure resolves
    attempt = 2;
    await tracker.cleanup();
    expect(tracker.getTrackedCounts()).toEqual({
      documents: 0,
      tasks: 0,
      divisions: 0,
      invitations: 0,
      activities: 0,
      memberships: 0,
      workspaces: 0,
      users: 0,
    });
  });

  it("contains zero TRUNCATE or broad LIKE/ILIKE delete operations in harness cleanup source", () => {
    const harnessSource = readFileSync(
      path.resolve(process.cwd(), "tests/integration/harness.ts"),
      "utf8"
    );
    expect(harnessSource).not.toMatch(/\bTRUNCATE\b/i);
    expect(harnessSource).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(harnessSource).not.toMatch(/\bilike\s*\(/i);
    expect(harnessSource).not.toMatch(/\blike\s*\(/i);
  });

  it("closes the allocated database pool if partial initialization fails in createLiveIntegrationContext (H-3)", async () => {
    const poolEndSpy = vi.fn(async () => undefined);
    const fakeHandle = {
      db: {} as DatabaseClient,
      pool: { end: poolEndSpy },
      connectionString: VALID_POOLED_URL,
    } as unknown as ManagedDatabaseHandle;

    await expect(
      createLiveIntegrationContext({
        loadEnv: () => validateLiveIntegrationEnv(baseEnv()),
        createHandle: () => fakeHandle,
        createAuthInstance: () => {
          throw new Error("Simulated createAuth init failure");
        },
      })
    ).rejects.toThrow("Simulated createAuth init failure");

    expect(poolEndSpy).toHaveBeenCalledTimes(1);

    // If pool.end() also rejects, both errors are preserved in AggregateError
    const failingPoolEndSpy = vi.fn(async () => {
      throw new Error("Simulated pool close failure");
    });
    const fakeHandle2 = {
      db: {} as DatabaseClient,
      pool: { end: failingPoolEndSpy },
      connectionString: VALID_POOLED_URL,
    } as unknown as ManagedDatabaseHandle;

    let caught: unknown;
    try {
      await createLiveIntegrationContext({
        loadEnv: () => validateLiveIntegrationEnv(baseEnv()),
        createHandle: () => fakeHandle2,
        createAuthInstance: () => {
          throw new Error("Primary init error");
        },
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).errors).toHaveLength(2);
  });

  it("verifies real production createAuth() Origin enforcement in an isolated NODE_ENV=development child process with zero DB access", async () => {
    const untrusted = await runIsolatedOriginCheckProbe({
      baseURL: "http://localhost:3000",
      trustedOrigins: [],
      endpointPath: "/api/auth/sign-out",
      requestOrigin: "https://untrusted.example.invalid",
      cookieHeader: "organisasiku.session_token=synthetic-offline-probe",
    });

    expect(untrusted.nodeEnv).toBe("development");
    expect(untrusted.betterAuthIsTest).toBe(false);
    expect(untrusted.dbTouched).toBe(false);
    expect(untrusted.status).toBe(403);
    expect(untrusted.errorCode).toBe("INVALID_ORIGIN");

    // Positive control: a trusted Origin passes Origin validation (not 403 INVALID_ORIGIN).
    const trusted = await runIsolatedOriginCheckProbe({
      baseURL: "http://localhost:3000",
      trustedOrigins: [],
      endpointPath: "/api/auth/sign-out",
      requestOrigin: "http://localhost:3000",
      cookieHeader: "organisasiku.session_token=synthetic-offline-probe",
    });

    expect(trusted.nodeEnv).toBe("development");
    expect(trusted.betterAuthIsTest).toBe(false);
    expect(trusted.status).not.toBe(403);
    expect(trusted.errorCode).not.toBe("INVALID_ORIGIN");
  }, 20_000);
});
