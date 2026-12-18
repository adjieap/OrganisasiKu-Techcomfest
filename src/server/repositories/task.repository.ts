import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { withTransaction } from "@/lib/db";
import { activity } from "@/lib/db/activity-schema";
import { user } from "@/lib/db/auth-schema";
import {
  activityDivision,
  activityTask,
  type ActivityDivisionRow,
  type ActivityTaskRow,
} from "@/lib/db/task-schema";
import { workspaceMember } from "@/lib/db/workspace-schema";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/errors/app-error";
import type {
  CreateDivisionPayload,
  CreateTaskPayload,
  UpdateDivisionPayload,
  UpdateTaskPayload,
} from "@/lib/validation/task";
import {
  assertVerifiedRepositoryContext,
  assertWritableRepositoryContext,
  type EventRepositoryContext,
  type WorkspaceMemberRepositoryContext,
  type WritableEventRepositoryContext,
} from "@/server/repositories/base";
import { isWorkspaceRole, type IsoDateString } from "@/types/domain";
import {
  computeEventHealthSummary,
  type ActivityDivisionDTO,
  type ActivityTaskDTO,
  type WorkspaceDeadlineDTO,
  type WorkspaceDeadlinesOverviewDTO,
} from "@/types/task";
import {
  computeMyTasksOverview,
  computeWorkspaceWorkloadOverview,
  type MyTasksOverviewDTO,
  type RawTaskForWorkload,
  type WorkspaceWorkloadOverviewDTO,
} from "@/types/workload";

/**
 * Formats the current calendar date (`YYYY-MM-DD`) in `Asia/Jakarta` (WIB)
 * so Indonesian student-organization deadlines never drift due to UTC midnight.
 */
export function getTodayJakartaIsoDate(now: Date = new Date()): IsoDateString {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}

function isUniqueViolationError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    if ((current as { code?: unknown }).code === "23505") {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

function isTaskOverdueIso(
  status: ActivityTaskRow["status"],
  dueDate: string,
  referenceDate: string,
  isActivityArchived: boolean
): boolean {
  if (isActivityArchived) return false;
  if (status === "done" || status === "cancelled") return false;
  return dueDate < referenceDate;
}

function toDivisionDTO(
  row: ActivityDivisionRow,
  counts: {
    totalNonCancelledTasks: number;
    completedTasks: number;
    cancelledTasks: number;
    overdueTasks: number;
    totalTasks: number;
  },
  writable: boolean
): ActivityDivisionDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    activityId: row.activityId,
    name: row.name,
    description: row.description,
    coordinatorName: row.coordinatorName,
    sortOrder: row.sortOrder,
    health: computeEventHealthSummary(counts),
    canEdit: writable,
    canDelete: writable && counts.totalTasks === 0,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toTaskDTO(
  row: ActivityTaskRow,
  divisionName: string,
  creatorName: string,
  referenceDate: string,
  isActivityArchived: boolean,
  writable: boolean
): ActivityTaskDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    activityId: row.activityId,
    divisionId: row.divisionId,
    divisionName,
    title: row.title,
    description: row.description,
    assigneeName: row.assigneeName,
    assigneeUserId: row.assigneeUserId,
    dueDate: row.dueDate,
    status: row.status,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    isOverdue: isTaskOverdueIso(
      row.status,
      row.dueDate,
      referenceDate,
      isActivityArchived
    ),
    canEdit: writable,
    createdByUserId: row.createdByUserId,
    creatorName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertActiveAdminAndUnarchivedActivityInTx(
  tx: Parameters<Parameters<typeof withTransaction>[0]>[0],
  ctx: WritableEventRepositoryContext
): Promise<void> {
  if (!isWorkspaceRole(ctx.auth.role)) {
    throw new ForbiddenError(
      "Active workspace administrative privileges are required."
    );
  }

  const [activeAdmin] = await tx
    .select({ id: workspaceMember.id })
    .from(workspaceMember)
    .where(
      and(
        eq(workspaceMember.workspaceId, ctx.auth.workspaceId),
        eq(workspaceMember.userId, ctx.auth.actor.userId),
        eq(workspaceMember.role, ctx.auth.role),
        eq(workspaceMember.status, "active")
      )
    )
    .limit(1);

  if (!activeAdmin) {
    throw new ForbiddenError(
      "Workspace administrative membership is no longer active."
    );
  }

  const [actRow] = await tx
    .select({
      id: activity.id,
      status: activity.status,
      archivedAt: activity.archivedAt,
    })
    .from(activity)
    .where(
      and(
        eq(activity.id, ctx.auth.eventId),
        eq(activity.workspaceId, ctx.auth.workspaceId)
      )
    )
    .limit(1);

  if (!actRow) {
    throw new NotFoundError("Kegiatan tidak ditemukan.");
  }

  if (actRow.archivedAt !== null || actRow.status === "archived") {
    throw new ConflictError(
      "Kegiatan yang sudah diarsipkan bersifat hanya-baca dan tidak dapat diubah."
    );
  }
}

/**
 * Lists all custom divisions for a verified activity along with deterministic
 * per-division Event Health metrics.
 */
export async function listDivisionsByAuthorizedContext(
  ctx: EventRepositoryContext,
  canManageActivities: boolean,
  referenceDate: IsoDateString = getTodayJakartaIsoDate()
): Promise<ActivityDivisionDTO[]> {
  assertVerifiedRepositoryContext(ctx, "event");

  const writable = canManageActivities && !ctx.auth.isArchived;

  const [divisions, tasks] = await Promise.all([
    ctx.db
      .select()
      .from(activityDivision)
      .where(
        and(
          eq(activityDivision.workspaceId, ctx.auth.workspaceId),
          eq(activityDivision.activityId, ctx.auth.eventId)
        )
      )
      .orderBy(asc(activityDivision.sortOrder), asc(activityDivision.createdAt)),
    ctx.db
      .select({
        divisionId: activityTask.divisionId,
        status: activityTask.status,
        dueDate: activityTask.dueDate,
      })
      .from(activityTask)
      .where(
        and(
          eq(activityTask.workspaceId, ctx.auth.workspaceId),
          eq(activityTask.activityId, ctx.auth.eventId)
        )
      ),
  ]);

  const countsByDivision = new Map<
    string,
    {
      totalNonCancelledTasks: number;
      completedTasks: number;
      cancelledTasks: number;
      overdueTasks: number;
      totalTasks: number;
    }
  >();

  for (const task of tasks) {
    const bucket = countsByDivision.get(task.divisionId) ?? {
      totalNonCancelledTasks: 0,
      completedTasks: 0,
      cancelledTasks: 0,
      overdueTasks: 0,
      totalTasks: 0,
    };
    bucket.totalTasks += 1;
    if (task.status === "cancelled") {
      bucket.cancelledTasks += 1;
    } else {
      bucket.totalNonCancelledTasks += 1;
      if (task.status === "done") {
        bucket.completedTasks += 1;
      } else if (
        isTaskOverdueIso(
          task.status,
          task.dueDate,
          referenceDate,
          ctx.auth.isArchived
        )
      ) {
        bucket.overdueTasks += 1;
      }
    }
    countsByDivision.set(task.divisionId, bucket);
  }

  return divisions.map((div) =>
    toDivisionDTO(
      div,
      countsByDivision.get(div.id) ?? {
        totalNonCancelledTasks: 0,
        completedTasks: 0,
        cancelledTasks: 0,
        overdueTasks: 0,
        totalTasks: 0,
      },
      writable
    )
  );
}

/**
 * Creates a custom division inside an interactive transaction with TOCTOU
 * active-admin and archive-lock re-verification.
 */
export async function createDivisionByAuthorizedContext(
  ctx: WritableEventRepositoryContext,
  input: CreateDivisionPayload
): Promise<ActivityDivisionDTO> {
  assertWritableRepositoryContext(ctx, "event");

  const divisionId = randomUUID();

  try {
    return await withTransaction(async (tx) => {
      await assertActiveAdminAndUnarchivedActivityInTx(tx, ctx);

      const existingCountRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(activityDivision)
        .where(
          and(
            eq(activityDivision.workspaceId, ctx.auth.workspaceId),
            eq(activityDivision.activityId, ctx.auth.eventId)
          )
        );

      const nextSortOrder = Number(existingCountRows[0]?.count ?? 0);

      const [inserted] = await tx
        .insert(activityDivision)
        .values({
          id: divisionId,
          workspaceId: ctx.auth.workspaceId,
          activityId: ctx.auth.eventId,
          name: input.name,
          description: input.description,
          coordinatorName: input.coordinatorName,
          sortOrder: nextSortOrder,
          createdByUserId: ctx.auth.actor.userId,
        })
        .returning();

      if (!inserted) {
        throw new Error("Division insert returned no record.");
      }

      return toDivisionDTO(
        inserted,
        {
          totalNonCancelledTasks: 0,
          completedTasks: 0,
          cancelledTasks: 0,
          overdueTasks: 0,
          totalTasks: 0,
        },
        true
      );
    }, ctx.db);
  } catch (error) {
    if (isUniqueViolationError(error)) {
      throw new ConflictError(
        "Nama divisi tersebut sudah ada pada kegiatan ini."
      );
    }
    throw error;
  }
}

/**
 * Updates a custom division inside an interactive transaction with archive lock.
 */
export async function updateDivisionByAuthorizedContext(
  ctx: WritableEventRepositoryContext,
  divisionId: string,
  input: UpdateDivisionPayload,
  referenceDate: IsoDateString = getTodayJakartaIsoDate()
): Promise<ActivityDivisionDTO> {
  assertWritableRepositoryContext(ctx, "event");

  try {
    return await withTransaction(async (tx) => {
      await assertActiveAdminAndUnarchivedActivityInTx(tx, ctx);

      const [existing] = await tx
        .select()
        .from(activityDivision)
        .where(
          and(
            eq(activityDivision.id, divisionId),
            eq(activityDivision.activityId, ctx.auth.eventId),
            eq(activityDivision.workspaceId, ctx.auth.workspaceId)
          )
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundError("Divisi tidak ditemukan pada kegiatan ini.");
      }

      const [updated] = await tx
        .update(activityDivision)
        .set({
          name: input.name ?? existing.name,
          description: input.description ?? existing.description,
          coordinatorName:
            input.coordinatorName !== undefined
              ? input.coordinatorName
              : existing.coordinatorName,
          updatedAt: sql`now()`,
        })
        .where(
          and(
            eq(activityDivision.id, existing.id),
            eq(activityDivision.activityId, ctx.auth.eventId),
            eq(activityDivision.workspaceId, ctx.auth.workspaceId)
          )
        )
        .returning();

      if (!updated) {
        throw new NotFoundError("Divisi tidak ditemukan pada kegiatan ini.");
      }

      const tasks = await tx
        .select({
          status: activityTask.status,
          dueDate: activityTask.dueDate,
        })
        .from(activityTask)
        .where(
          and(
            eq(activityTask.divisionId, updated.id),
            eq(activityTask.activityId, ctx.auth.eventId),
            eq(activityTask.workspaceId, ctx.auth.workspaceId)
          )
        );

      let totalNonCancelledTasks = 0;
      let completedTasks = 0;
      let cancelledTasks = 0;
      let overdueTasks = 0;
      for (const t of tasks) {
        if (t.status === "cancelled") {
          cancelledTasks += 1;
        } else {
          totalNonCancelledTasks += 1;
          if (t.status === "done") {
            completedTasks += 1;
          } else if (isTaskOverdueIso(t.status, t.dueDate, referenceDate, false)) {
            overdueTasks += 1;
          }
        }
      }

      return toDivisionDTO(
        updated,
        {
          totalNonCancelledTasks,
          completedTasks,
          cancelledTasks,
          overdueTasks,
          totalTasks: tasks.length,
        },
        true
      );
    }, ctx.db);
  } catch (error) {
    if (isUniqueViolationError(error)) {
      throw new ConflictError(
        "Nama divisi tersebut sudah digunakan pada kegiatan ini."
      );
    }
    throw error;
  }
}

/**
 * Deletes an EMPTY custom division inside an interactive transaction.
 * Refuses to delete a division that still owns any tasks (including cancelled
 * or completed tasks) so operational history is never silently dropped.
 */
export async function deleteDivisionByAuthorizedContext(
  ctx: WritableEventRepositoryContext,
  divisionId: string
): Promise<{ readonly deletedId: string }> {
  assertWritableRepositoryContext(ctx, "event");

  return withTransaction(async (tx) => {
    await assertActiveAdminAndUnarchivedActivityInTx(tx, ctx);

    const [existing] = await tx
      .select({ id: activityDivision.id })
      .from(activityDivision)
      .where(
        and(
          eq(activityDivision.id, divisionId),
          eq(activityDivision.activityId, ctx.auth.eventId),
          eq(activityDivision.workspaceId, ctx.auth.workspaceId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Divisi tidak ditemukan pada kegiatan ini.");
    }

    const [linkedTask] = await tx
      .select({ id: activityTask.id })
      .from(activityTask)
      .where(
        and(
          eq(activityTask.divisionId, existing.id),
          eq(activityTask.activityId, ctx.auth.eventId),
          eq(activityTask.workspaceId, ctx.auth.workspaceId)
        )
      )
      .limit(1);

    if (linkedTask) {
      throw new ConflictError(
        "Divisi yang masih memiliki catatan tugas tidak dapat dihapus. Pindahkan tugas ke divisi lain terlebih dahulu."
      );
    }

    await tx
      .delete(activityDivision)
      .where(
        and(
          eq(activityDivision.id, existing.id),
          eq(activityDivision.activityId, ctx.auth.eventId),
          eq(activityDivision.workspaceId, ctx.auth.workspaceId)
        )
      );

    return { deletedId: existing.id };
  }, ctx.db);
}

/**
 * Lists all tasks for a verified activity, ordered by due date then creation.
 */
export async function listTasksByAuthorizedContext(
  ctx: EventRepositoryContext,
  canManageActivities: boolean,
  referenceDate: IsoDateString = getTodayJakartaIsoDate()
): Promise<ActivityTaskDTO[]> {
  assertVerifiedRepositoryContext(ctx, "event");

  const writable = canManageActivities && !ctx.auth.isArchived;

  const rows = await ctx.db
    .select({
      task: activityTask,
      divisionName: activityDivision.name,
      creatorName: user.name,
    })
    .from(activityTask)
    .innerJoin(
      activityDivision,
      eq(activityTask.divisionId, activityDivision.id)
    )
    .innerJoin(user, eq(activityTask.createdByUserId, user.id))
    .where(
      and(
        eq(activityTask.workspaceId, ctx.auth.workspaceId),
        eq(activityTask.activityId, ctx.auth.eventId)
      )
    )
    .orderBy(asc(activityTask.dueDate), asc(activityTask.createdAt));

  return rows.map((row) =>
    toTaskDTO(
      row.task,
      row.divisionName,
      row.creatorName,
      referenceDate,
      ctx.auth.isArchived,
      writable
    )
  );
}

/**
 * Creates a task strictly bound to a division within the same workspace and
 * non-archived activity.
 */
export async function createTaskByAuthorizedContext(
  ctx: WritableEventRepositoryContext,
  input: CreateTaskPayload,
  referenceDate: IsoDateString = getTodayJakartaIsoDate()
): Promise<ActivityTaskDTO> {
  assertWritableRepositoryContext(ctx, "event");

  const taskId = randomUUID();

  return withTransaction(async (tx) => {
    await assertActiveAdminAndUnarchivedActivityInTx(tx, ctx);

    const [divRow] = await tx
      .select({ id: activityDivision.id, name: activityDivision.name })
      .from(activityDivision)
      .where(
        and(
          eq(activityDivision.id, input.divisionId),
          eq(activityDivision.activityId, ctx.auth.eventId),
          eq(activityDivision.workspaceId, ctx.auth.workspaceId)
        )
      )
      .limit(1);

    if (!divRow) {
      throw new NotFoundError(
        "Divisi tujuan tidak ditemukan pada kegiatan ini."
      );
    }

    let validatedAssigneeUserId: string | null = null;
    if (input.assigneeUserId) {
      const [memberRow] = await tx
        .select({ userId: workspaceMember.userId })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, ctx.auth.workspaceId),
            eq(workspaceMember.userId, input.assigneeUserId),
            eq(workspaceMember.status, "active")
          )
        )
        .limit(1);
      if (memberRow) {
        validatedAssigneeUserId = memberRow.userId;
      }
    }

    const [inserted] = await tx
      .insert(activityTask)
      .values({
        id: taskId,
        workspaceId: ctx.auth.workspaceId,
        activityId: ctx.auth.eventId,
        divisionId: divRow.id,
        title: input.title,
        description: input.description,
        assigneeName: input.assigneeName,
        assigneeUserId: validatedAssigneeUserId,
        dueDate: input.dueDate,
        status: input.status,
        completedAt: input.status === "done" ? sql`now()` : null,
        createdByUserId: ctx.auth.actor.userId,
      })
      .returning();

    if (!inserted) {
      throw new Error("Task insert returned no record.");
    }

    return toTaskDTO(
      inserted,
      divRow.name,
      ctx.auth.actor.name,
      referenceDate,
      false,
      true
    );
  }, ctx.db);
}

/**
 * Updates a task inside an interactive transaction with TOCTOU admin re-check,
 * archive lock, tenant-bound division validation, and DB-timestamp `completed_at`.
 */
export async function updateTaskByAuthorizedContext(
  ctx: WritableEventRepositoryContext,
  taskId: string,
  input: UpdateTaskPayload,
  referenceDate: IsoDateString = getTodayJakartaIsoDate()
): Promise<ActivityTaskDTO> {
  assertWritableRepositoryContext(ctx, "event");

  return withTransaction(async (tx) => {
    await assertActiveAdminAndUnarchivedActivityInTx(tx, ctx);

    const [existing] = await tx
      .select({
        task: activityTask,
        divisionName: activityDivision.name,
        creatorName: user.name,
      })
      .from(activityTask)
      .innerJoin(
        activityDivision,
        eq(activityTask.divisionId, activityDivision.id)
      )
      .innerJoin(user, eq(activityTask.createdByUserId, user.id))
      .where(
        and(
          eq(activityTask.id, taskId),
          eq(activityTask.activityId, ctx.auth.eventId),
          eq(activityTask.workspaceId, ctx.auth.workspaceId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Tugas tidak ditemukan pada kegiatan ini.");
    }

    let nextDivisionId = existing.task.divisionId;
    let nextDivisionName = existing.divisionName;
    if (input.divisionId && input.divisionId !== existing.task.divisionId) {
      const [divRow] = await tx
        .select({ id: activityDivision.id, name: activityDivision.name })
        .from(activityDivision)
        .where(
          and(
            eq(activityDivision.id, input.divisionId),
            eq(activityDivision.activityId, ctx.auth.eventId),
            eq(activityDivision.workspaceId, ctx.auth.workspaceId)
          )
        )
        .limit(1);

      if (!divRow) {
        throw new NotFoundError(
          "Divisi tujuan tidak ditemukan pada kegiatan ini."
        );
      }
      nextDivisionId = divRow.id;
      nextDivisionName = divRow.name;
    }

    let nextAssigneeUserId = existing.task.assigneeUserId;
    if (input.assigneeUserId !== undefined) {
      if (input.assigneeUserId === null) {
        nextAssigneeUserId = null;
      } else {
        const [memberRow] = await tx
          .select({ userId: workspaceMember.userId })
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, ctx.auth.workspaceId),
              eq(workspaceMember.userId, input.assigneeUserId),
              eq(workspaceMember.status, "active")
            )
          )
          .limit(1);
        nextAssigneeUserId = memberRow ? memberRow.userId : null;
      }
    }

    const nextStatus = input.status ?? existing.task.status;
    const completedAtValue =
      nextStatus === "done"
        ? existing.task.completedAt
          ? existing.task.completedAt
          : sql`now()`
        : null;

    const [updated] = await tx
      .update(activityTask)
      .set({
        divisionId: nextDivisionId,
        title: input.title ?? existing.task.title,
        description: input.description ?? existing.task.description,
        assigneeName: input.assigneeName ?? existing.task.assigneeName,
        assigneeUserId: nextAssigneeUserId,
        dueDate: input.dueDate ?? existing.task.dueDate,
        status: nextStatus,
        completedAt: completedAtValue,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(activityTask.id, existing.task.id),
          eq(activityTask.activityId, ctx.auth.eventId),
          eq(activityTask.workspaceId, ctx.auth.workspaceId)
        )
      )
      .returning();

    if (!updated) {
      throw new NotFoundError("Tugas tidak ditemukan pada kegiatan ini.");
    }

    return toTaskDTO(
      updated,
      nextDivisionName,
      existing.creatorName,
      referenceDate,
      false,
      true
    );
  }, ctx.db);
}

/**
 * Returns upcoming/overdue incomplete tasks across non-archived activities in
 * the workspace AND the aggregate overall Event Health across the workspace.
 */
export async function listWorkspaceDeadlinesByAuthorizedContext(
  ctx: WorkspaceMemberRepositoryContext,
  options: { readonly limit?: number; readonly referenceDate?: IsoDateString } = {}
): Promise<WorkspaceDeadlinesOverviewDTO> {
  assertVerifiedRepositoryContext(ctx, "workspace_member");

  const limit = Math.min(Math.max(options.limit ?? 8, 1), 25);
  const referenceDate = options.referenceDate ?? getTodayJakartaIsoDate();

  const [deadlineRows, allNonArchivedTasks] = await Promise.all([
    ctx.db
      .select({
        id: activityTask.id,
        workspaceId: activityTask.workspaceId,
        activityId: activityTask.activityId,
        activityTitle: activity.title,
        divisionId: activityTask.divisionId,
        divisionName: activityDivision.name,
        title: activityTask.title,
        assigneeName: activityTask.assigneeName,
        dueDate: activityTask.dueDate,
        status: activityTask.status,
      })
      .from(activityTask)
      .innerJoin(activity, eq(activityTask.activityId, activity.id))
      .innerJoin(
        activityDivision,
        eq(activityTask.divisionId, activityDivision.id)
      )
      .where(
        and(
          eq(activityTask.workspaceId, ctx.auth.workspaceId),
          isNull(activity.archivedAt),
          ne(activity.status, "archived"),
          ne(activityTask.status, "done"),
          ne(activityTask.status, "cancelled")
        )
      )
      .orderBy(asc(activityTask.dueDate), asc(activityTask.createdAt))
      .limit(limit),
    ctx.db
      .select({
        status: activityTask.status,
        dueDate: activityTask.dueDate,
      })
      .from(activityTask)
      .innerJoin(activity, eq(activityTask.activityId, activity.id))
      .where(
        and(
          eq(activityTask.workspaceId, ctx.auth.workspaceId),
          isNull(activity.archivedAt),
          ne(activity.status, "archived")
        )
      ),
  ]);

  let totalNonCancelledTasks = 0;
  let completedTasks = 0;
  let cancelledTasks = 0;
  let overdueTasks = 0;

  for (const t of allNonArchivedTasks) {
    if (t.status === "cancelled") {
      cancelledTasks += 1;
    } else {
      totalNonCancelledTasks += 1;
      if (t.status === "done") {
        completedTasks += 1;
      } else if (t.dueDate < referenceDate) {
        overdueTasks += 1;
      }
    }
  }

  const deadlines: WorkspaceDeadlineDTO[] = deadlineRows.map((row) => ({
    ...row,
    isOverdue: row.dueDate < referenceDate,
  }));

  return {
    referenceDate,
    deadlines,
    overallHealth: computeEventHealthSummary({
      totalNonCancelledTasks,
      completedTasks,
      cancelledTasks,
      overdueTasks,
    }),
  };
}

/**
 * Returns tenant-isolated workload distribution per PIC across non-archived
 * activities in the workspace. Optionally filtered by activityId / divisionId.
 */
export async function getWorkspaceWorkloadByAuthorizedContext(
  ctx: WorkspaceMemberRepositoryContext,
  options: {
    readonly canRedistribute: boolean;
    readonly activityId?: string;
    readonly divisionId?: string;
    readonly referenceDate?: IsoDateString;
  }
): Promise<WorkspaceWorkloadOverviewDTO> {
  assertVerifiedRepositoryContext(ctx, "workspace_member");

  const referenceDate = options.referenceDate ?? getTodayJakartaIsoDate();

  const [activityRows, divisionRows, taskRows] = await Promise.all([
    ctx.db
      .select({
        id: activity.id,
        title: activity.title,
      })
      .from(activity)
      .where(
        and(
          eq(activity.workspaceId, ctx.auth.workspaceId),
          isNull(activity.archivedAt),
          ne(activity.status, "archived")
        )
      )
      .orderBy(asc(activity.startDate), asc(activity.title)),
    ctx.db
      .select({
        id: activityDivision.id,
        activityId: activityDivision.activityId,
        name: activityDivision.name,
      })
      .from(activityDivision)
      .innerJoin(activity, eq(activityDivision.activityId, activity.id))
      .where(
        and(
          eq(activityDivision.workspaceId, ctx.auth.workspaceId),
          eq(activity.workspaceId, ctx.auth.workspaceId),
          isNull(activity.archivedAt),
          ne(activity.status, "archived")
        )
      )
      .orderBy(asc(activityDivision.sortOrder), asc(activityDivision.name)),
    ctx.db
      .select({
        id: activityTask.id,
        activityId: activityTask.activityId,
        activityTitle: activity.title,
        divisionId: activityTask.divisionId,
        divisionName: activityDivision.name,
        title: activityTask.title,
        assigneeName: activityTask.assigneeName,
        assigneeUserId: activityTask.assigneeUserId,
        dueDate: activityTask.dueDate,
        status: activityTask.status,
      })
      .from(activityTask)
      .innerJoin(activity, eq(activityTask.activityId, activity.id))
      .innerJoin(
        activityDivision,
        eq(activityTask.divisionId, activityDivision.id)
      )
      .where(
        and(
          eq(activityTask.workspaceId, ctx.auth.workspaceId),
          eq(activity.workspaceId, ctx.auth.workspaceId),
          eq(activityDivision.workspaceId, ctx.auth.workspaceId),
          isNull(activity.archivedAt),
          ne(activity.status, "archived"),
          ne(activityTask.status, "cancelled")
        )
      )
      .orderBy(asc(activityTask.dueDate), asc(activityTask.createdAt)),
  ]);

  const rawTasks: RawTaskForWorkload[] = taskRows;

  return computeWorkspaceWorkloadOverview({
    tasks: rawTasks,
    activities: activityRows,
    divisions: divisionRows,
    referenceDate,
    canRedistribute: options.canRedistribute,
    activityIdFilter: options.activityId ?? null,
    divisionIdFilter: options.divisionId ?? null,
  });
}

/**
 * Returns tasks across non-archived activities in the workspace assigned to
 * the currently authenticated actor (matched by assigneeUserId or exact
 * normalized assigneeName), strictly tenant-scoped to `ctx.auth.workspaceId`.
 */
export async function listMyWorkspaceTasksByAuthorizedContext(
  ctx: WorkspaceMemberRepositoryContext,
  options: {
    readonly canUpdateTaskStatus: boolean;
    readonly activityId?: string;
    readonly referenceDate?: IsoDateString;
  }
): Promise<MyTasksOverviewDTO> {
  assertVerifiedRepositoryContext(ctx, "workspace_member");

  const referenceDate = options.referenceDate ?? getTodayJakartaIsoDate();

  const taskRows = await ctx.db
    .select({
      id: activityTask.id,
      activityId: activityTask.activityId,
      activityTitle: activity.title,
      divisionId: activityTask.divisionId,
      divisionName: activityDivision.name,
      title: activityTask.title,
      assigneeName: activityTask.assigneeName,
      assigneeUserId: activityTask.assigneeUserId,
      dueDate: activityTask.dueDate,
      status: activityTask.status,
    })
    .from(activityTask)
    .innerJoin(activity, eq(activityTask.activityId, activity.id))
    .innerJoin(
      activityDivision,
      eq(activityTask.divisionId, activityDivision.id)
    )
    .where(
      and(
        eq(activityTask.workspaceId, ctx.auth.workspaceId),
        eq(activity.workspaceId, ctx.auth.workspaceId),
        eq(activityDivision.workspaceId, ctx.auth.workspaceId),
        isNull(activity.archivedAt),
        ne(activity.status, "archived"),
        ne(activityTask.status, "cancelled")
      )
    )
    .orderBy(asc(activityTask.dueDate), asc(activityTask.createdAt));

  return computeMyTasksOverview({
    tasks: taskRows,
    actorUserId: ctx.auth.actor.userId,
    actorName: ctx.auth.actor.name,
    referenceDate,
    canUpdateTaskStatus: options.canUpdateTaskStatus,
    activityIdFilter: options.activityId ?? null,
  });
}
