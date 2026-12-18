import { describe, expect, it, vi } from "vitest";
import { toEventHealthSummary } from "@/lib/api/tasks";
import type { DatabaseClient } from "@/lib/db";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/errors/app-error";
import {
  createDivisionSchema,
  createTaskSchema,
  updateDivisionSchema,
  updateTaskSchema,
} from "@/lib/validation/task";
import { authorizeActivityWrite } from "@/server/policies/activity-auth";
import type { WorkspaceMembershipLookupRow } from "@/server/policies/workspace-auth";
import {
  createDivisionByAuthorizedContext,
  createTaskByAuthorizedContext,
  deleteDivisionByAuthorizedContext,
  getWorkspaceWorkloadByAuthorizedContext,
  listMyWorkspaceTasksByAuthorizedContext,
} from "@/server/repositories/task.repository";
import {
  createActivityDivision,
  createActivityTask,
  deleteActivityDivision,
  getMyWorkspaceTasksOverview,
  getWorkspaceWorkloadOverview,
  updateActivityDivision,
  updateActivityTask,
} from "@/server/services/task.service";
import type { AuthenticatedActor } from "@/types/domain";
import { computeEventHealthSummary } from "@/types/task";

const ADMIN_ACTOR: AuthenticatedActor = {
  userId: "user-admin",
  email: "admin@hmif.example.invalid",
  name: "Nadia Kusuma",
};

const MEMBER_ACTOR: AuthenticatedActor = {
  userId: "user-member",
  email: "ilham@hmif.example.invalid",
  name: "Ilham Ramadhan",
};

const FAKE_DB = {} as DatabaseClient;

function makeSession(actor: AuthenticatedActor) {
  return async () => ({
    actor,
    sessionId: `sess-${actor.userId}`,
    expiresAt: new Date("2026-12-31T00:00:00.000Z"),
  });
}

async function makeWritableEventCtx(db: DatabaseClient) {
  return authorizeActivityWrite("ws-1", "act-1", {
    requireSession: makeSession(ADMIN_ACTOR),
    getDatabase: () => db,
    loadMembership: async (): Promise<WorkspaceMembershipLookupRow> => ({
      workspaceId: "ws-1",
      workspaceMode: "organization",
      memberRole: "admin_ketua_organisasi",
      memberStatus: "active",
    }),
    loadActivity: async () => ({
      id: "act-1",
      workspaceId: "ws-1",
      archivedAt: null,
    }),
  });
}

describe("Deterministic Event Health Computation (PRODUCT.md)", () => {
  it("returns Belum Ada Data when total non-cancelled tasks is 0 (even with cancelled tasks)", () => {
    const h = computeEventHealthSummary({
      totalNonCancelledTasks: 0,
      completedTasks: 0,
      cancelledTasks: 3,
      overdueTasks: 0,
    });
    expect(h.completionPercentage).toBeNull();
    expect(h.needsAttention).toBe(false);
    expect(h.statusLabel).toBe("Belum Ada Data");
    expect(h.cancelledTasks).toBe(3);

    const ui = toEventHealthSummary(h, false);
    expect(ui.warningState).toBe("no_data");
    expect(ui.warningLabel).toBe("Belum Ada Data");
  });

  it("computes completion = completed / all non-cancelled * 100% and flags Perlu Perhatian when overdue > 0", () => {
    const attention = computeEventHealthSummary({
      totalNonCancelledTasks: 5,
      completedTasks: 3,
      cancelledTasks: 2,
      overdueTasks: 1,
    });
    expect(attention.completionPercentage).toBe(60);
    expect(attention.needsAttention).toBe(true);
    expect(attention.statusLabel).toBe("Perlu Perhatian");

    const uiWarn = toEventHealthSummary(attention, false);
    expect(uiWarn.warningState).toBe("needs_attention");
    expect(uiWarn.overdueIncompleteCount).toBe(1);

    const uiArchived = toEventHealthSummary(attention, true);
    expect(uiArchived.warningState).toBe("archived");
    expect(uiArchived.overdueIncompleteCount).toBe(0);
  });

  it("returns Sesuai Jadwal when non-cancelled tasks exist and overdue === 0", () => {
    const ok = computeEventHealthSummary({
      totalNonCancelledTasks: 4,
      completedTasks: 3,
      overdueTasks: 0,
    });
    expect(ok.completionPercentage).toBe(75);
    expect(ok.needsAttention).toBe(false);
    expect(ok.statusLabel).toBe("Sesuai Jadwal");

    const uiOk = toEventHealthSummary(ok, false);
    expect(uiOk.warningState).toBe("on_track");
  });
});

describe("Division & Task Strict Zod v4 Validation", () => {
  it("handles omitted, null, and empty coordinatorName cleanly while enforcing .strict()", () => {
    const omitted = createDivisionSchema.safeParse({ name: "Divisi Acara" });
    expect(omitted.success).toBe(true);
    if (omitted.success) {
      expect(omitted.data.coordinatorName).toBeNull();
      expect(omitted.data.description).toBe("");
    }

    const blank = createDivisionSchema.safeParse({
      name: "Humas",
      coordinatorName: "   ",
    });
    expect(blank.success).toBe(true);
    if (blank.success) expect(blank.data.coordinatorName).toBeNull();

    const forged = createDivisionSchema.safeParse({
      name: "Humas",
      workspaceId: "ws-forged",
    });
    expect(forged.success).toBe(false);

    expect(updateDivisionSchema.safeParse({}).success).toBe(false);
  });

  it("validates calendar dates strictly and rejects unknown fields in task schemas", () => {
    const valid = createTaskSchema.safeParse({
      divisionId: "div-1",
      title: "Finalisasi MoU Media Partner",
      assigneeName: "Sinta Dewi",
      dueDate: "2026-10-05",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.status).toBe("todo");
      expect(valid.data.assigneeUserId).toBeNull();
    }

    // Invalid Gregorian date 2026-02-29 (2026 is not a leap year)
    const badDate = createTaskSchema.safeParse({
      divisionId: "div-1",
      title: "Tugas Tanggal Salah",
      assigneeName: "Sinta Dewi",
      dueDate: "2026-02-29",
    });
    expect(badDate.success).toBe(false);

    const forged = createTaskSchema.safeParse({
      divisionId: "div-1",
      title: "Tugas",
      assigneeName: "Sinta",
      dueDate: "2026-10-05",
      completedAt: "2026-10-01T00:00:00Z",
    });
    expect(forged.success).toBe(false);

    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(updateTaskSchema.safeParse({ status: "done" }).success).toBe(true);
  });
});

describe("Authorization Ordering in Task Service", () => {
  it("throws 403 ForbiddenError BEFORE payload validation for unauthorized internal member", async () => {
    const memberDeps = {
      requireSession: makeSession(MEMBER_ACTOR),
      getDatabase: () => FAKE_DB,
      loadMembership: async (): Promise<WorkspaceMembershipLookupRow> => ({
        workspaceId: "ws-1",
        workspaceMode: "organization",
        memberRole: "anggota_internal",
        memberStatus: "active",
      }),
      loadActivity: async () => ({
        id: "act-1",
        workspaceId: "ws-1",
        archivedAt: null,
      }),
    };

    await expect(
      createActivityDivision("ws-1", "act-1", { name: "" }, memberDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateActivityDivision("ws-1", "act-1", "div-1", {}, memberDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      deleteActivityDivision("ws-1", "act-1", "", memberDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      createActivityTask("ws-1", "act-1", { title: "" }, memberDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateActivityTask("ws-1", "act-1", "task-1", {}, memberDeps)
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("Division & Task Repository Governance Invariants", () => {
  it("blocks mutation with ConflictError if activity was archived concurrently inside transaction", async () => {
    let selectCall = 0;
    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectCall += 1;
              if (selectCall === 1) return [{ id: "mem-admin" }];
              return [
                {
                  id: "act-1",
                  status: "archived",
                  archivedAt: new Date("2026-06-01T00:00:00.000Z"),
                },
              ];
            },
          }),
        }),
      }),
    };
    const mockDb = {
      transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as DatabaseClient;

    const ctx = await makeWritableEventCtx(mockDb);

    await expect(
      createDivisionByAuthorizedContext(ctx, {
        name: "Divisi Acara",
        description: "",
        coordinatorName: null,
      })
    ).rejects.toThrow(ConflictError);
  });

  it("maps PG 23505 duplicate division name to ConflictError", async () => {
    const mockDb = {
      transaction: vi.fn(async () => {
        const err = new Error("duplicate key value violates unique constraint");
        (err as { code?: string }).code = "23505";
        throw err;
      }),
    } as unknown as DatabaseClient;

    const ctx = await makeWritableEventCtx(mockDb);

    await expect(
      createDivisionByAuthorizedContext(ctx, {
        name: "Divisi Acara",
        description: "",
        coordinatorName: null,
      })
    ).rejects.toThrow(ConflictError);
  });

  it("refuses deleting a division that still owns tasks with ConflictError", async () => {
    let selectCall = 0;
    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectCall += 1;
              if (selectCall === 1) return [{ id: "mem-admin" }];
              if (selectCall === 2) {
                return [{ id: "act-1", status: "active", archivedAt: null }];
              }
              if (selectCall === 3) return [{ id: "div-1" }];
              return [{ id: "task-still-attached" }];
            },
          }),
        }),
      }),
    };
    const mockDb = {
      transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as DatabaseClient;

    const ctx = await makeWritableEventCtx(mockDb);

    await expect(deleteDivisionByAuthorizedContext(ctx, "div-1")).rejects.toThrow(
      ConflictError
    );
  });

  it("rejects creating a task in a foreign/non-existent division with NotFoundError", async () => {
    let selectCall = 0;
    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectCall += 1;
              if (selectCall === 1) return [{ id: "mem-admin" }];
              if (selectCall === 2) {
                return [{ id: "act-1", status: "active", archivedAt: null }];
              }
              return []; // foreign division not found in (workspaceId, activityId)
            },
          }),
        }),
      }),
    };
    const mockDb = {
      transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as DatabaseClient;

    const ctx = await makeWritableEventCtx(mockDb);

    await expect(
      createTaskByAuthorizedContext(ctx, {
        divisionId: "div-foreign",
        title: "Cross-Activity Probe",
        description: "",
        assigneeName: "Sinta",
        assigneeUserId: null,
        dueDate: "2026-10-05",
        status: "todo",
      })
    ).rejects.toThrow(NotFoundError);
  });

  it("enforces authorization before query validation and rejects forged contexts on workload & my-tasks", async () => {
    const outsiderDeps = {
      requireSession: makeSession(MEMBER_ACTOR),
      getDatabase: () => FAKE_DB,
      loadMembership: async (): Promise<WorkspaceMembershipLookupRow | null> =>
        null,
    };

    // Malformed query must still fail closed with ForbiddenError for non-members (anti-enumeration)
    await expect(
      getWorkspaceWorkloadOverview(
        "ws-foreign",
        { activityId: "x".repeat(200) },
        outsiderDeps
      )
    ).rejects.toThrow(ForbiddenError);

    await expect(
      getMyWorkspaceTasksOverview(
        "ws-foreign",
        { activityId: "x".repeat(200) },
        outsiderDeps
      )
    ).rejects.toThrow(ForbiddenError);

    // Forged unsealed repository context must be rejected
    const forgedCtx = {
      db: FAKE_DB,
      auth: {
        actor: ADMIN_ACTOR,
        workspaceId: "ws-1",
        workspaceMode: "organization",
        effectiveRole: "admin_ketua_organisasi",
        resourceScope: "workspace_member",
        isArchived: false,
      },
    } as unknown as Parameters<typeof getWorkspaceWorkloadByAuthorizedContext>[0];

    await expect(
      getWorkspaceWorkloadByAuthorizedContext(forgedCtx, {
        canRedistribute: true,
        referenceDate: "2026-05-15",
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      listMyWorkspaceTasksByAuthorizedContext(forgedCtx, {
        canUpdateTaskStatus: true,
        referenceDate: "2026-05-15",
      })
    ).rejects.toThrow(ForbiddenError);
  });
});
