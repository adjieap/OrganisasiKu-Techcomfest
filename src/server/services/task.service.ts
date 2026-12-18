import "server-only";
import { ValidationError } from "@/lib/errors/app-error";
import {
  createDivisionSchema,
  createTaskSchema,
  updateDivisionSchema,
  updateTaskSchema,
} from "@/lib/validation/task";
import {
  myTasksQuerySchema,
  workloadQuerySchema,
} from "@/lib/validation/workload";
import {
  authorizeActivityListRead,
  authorizeActivityRead,
  authorizeActivityWrite,
  type ActivityAuthorizerDeps,
} from "@/server/policies/activity-auth";
import {
  createDivisionByAuthorizedContext,
  createTaskByAuthorizedContext,
  deleteDivisionByAuthorizedContext,
  getWorkspaceWorkloadByAuthorizedContext,
  listDivisionsByAuthorizedContext,
  listMyWorkspaceTasksByAuthorizedContext,
  listTasksByAuthorizedContext,
  listWorkspaceDeadlinesByAuthorizedContext,
  updateDivisionByAuthorizedContext,
  updateTaskByAuthorizedContext,
} from "@/server/repositories/task.repository";
import type {
  ActivityDivisionDTO,
  ActivityTaskDTO,
  WorkspaceDeadlinesOverviewDTO,
} from "@/types/task";
import type {
  MyTasksOverviewDTO,
  WorkspaceWorkloadOverviewDTO,
} from "@/types/workload";

export type TaskServiceDeps = ActivityAuthorizerDeps;

export async function listActivityDivisions(
  workspaceId: string,
  activityId: string,
  deps: TaskServiceDeps = {}
): Promise<ActivityDivisionDTO[]> {
  const { db, auth, canManageActivities } = await authorizeActivityRead(
    workspaceId,
    activityId,
    deps
  );
  return listDivisionsByAuthorizedContext({ db, auth }, canManageActivities);
}

export async function createActivityDivision(
  workspaceId: string,
  activityId: string,
  rawInput: unknown,
  deps: TaskServiceDeps = {}
): Promise<ActivityDivisionDTO> {
  const ctx = await authorizeActivityWrite(workspaceId, activityId, deps);

  const parsed = createDivisionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Data divisi tidak valid."
    );
  }

  return createDivisionByAuthorizedContext(ctx, parsed.data);
}

export async function updateActivityDivision(
  workspaceId: string,
  activityId: string,
  divisionId: string,
  rawInput: unknown,
  deps: TaskServiceDeps = {}
): Promise<ActivityDivisionDTO> {
  const ctx = await authorizeActivityWrite(workspaceId, activityId, deps);

  const normalizedDivisionId = divisionId.trim();
  if (!normalizedDivisionId) {
    throw new ValidationError("ID divisi tidak valid.");
  }

  const parsed = updateDivisionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Data pembaruan divisi tidak valid."
    );
  }

  return updateDivisionByAuthorizedContext(
    ctx,
    normalizedDivisionId,
    parsed.data
  );
}

export async function deleteActivityDivision(
  workspaceId: string,
  activityId: string,
  divisionId: string,
  deps: TaskServiceDeps = {}
): Promise<{ readonly deletedId: string }> {
  const ctx = await authorizeActivityWrite(workspaceId, activityId, deps);

  const normalizedDivisionId = divisionId.trim();
  if (!normalizedDivisionId) {
    throw new ValidationError("ID divisi tidak valid.");
  }

  return deleteDivisionByAuthorizedContext(ctx, normalizedDivisionId);
}

export async function listActivityTasks(
  workspaceId: string,
  activityId: string,
  deps: TaskServiceDeps = {}
): Promise<ActivityTaskDTO[]> {
  const { db, auth, canManageActivities } = await authorizeActivityRead(
    workspaceId,
    activityId,
    deps
  );
  return listTasksByAuthorizedContext({ db, auth }, canManageActivities);
}

export async function createActivityTask(
  workspaceId: string,
  activityId: string,
  rawInput: unknown,
  deps: TaskServiceDeps = {}
): Promise<ActivityTaskDTO> {
  const ctx = await authorizeActivityWrite(workspaceId, activityId, deps);

  const parsed = createTaskSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Data tugas tidak valid."
    );
  }

  return createTaskByAuthorizedContext(ctx, parsed.data);
}

export async function updateActivityTask(
  workspaceId: string,
  activityId: string,
  taskId: string,
  rawInput: unknown,
  deps: TaskServiceDeps = {}
): Promise<ActivityTaskDTO> {
  const ctx = await authorizeActivityWrite(workspaceId, activityId, deps);

  const normalizedTaskId = taskId.trim();
  if (!normalizedTaskId) {
    throw new ValidationError("ID tugas tidak valid.");
  }

  const parsed = updateTaskSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Data pembaruan tugas tidak valid."
    );
  }

  return updateTaskByAuthorizedContext(ctx, normalizedTaskId, parsed.data);
}

export async function getWorkspaceDeadlinesOverview(
  workspaceId: string,
  limit = 8,
  deps: TaskServiceDeps = {}
): Promise<WorkspaceDeadlinesOverviewDTO> {
  const { db, auth } = await authorizeActivityListRead(workspaceId, deps);
  return listWorkspaceDeadlinesByAuthorizedContext({ db, auth }, { limit });
}

export async function getWorkspaceWorkloadOverview(
  workspaceId: string,
  rawQuery: { readonly activityId?: string; readonly divisionId?: string } = {},
  deps: TaskServiceDeps = {}
): Promise<WorkspaceWorkloadOverviewDTO> {
  const { db, auth, canManageActivities } = await authorizeActivityListRead(
    workspaceId,
    deps
  );

  const parsed = workloadQuerySchema.safeParse({
    activityId: rawQuery.activityId || undefined,
    divisionId: rawQuery.divisionId || undefined,
  });
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Parameter filter beban kerja tidak valid."
    );
  }

  return getWorkspaceWorkloadByAuthorizedContext(
    { db, auth },
    {
      canRedistribute: canManageActivities,
      activityId: parsed.data.activityId,
      divisionId: parsed.data.divisionId,
    }
  );
}

export async function getMyWorkspaceTasksOverview(
  workspaceId: string,
  rawQuery: { readonly activityId?: string } = {},
  deps: TaskServiceDeps = {}
): Promise<MyTasksOverviewDTO> {
  const { db, auth, canManageActivities } = await authorizeActivityListRead(
    workspaceId,
    deps
  );

  const parsed = myTasksQuerySchema.safeParse({
    activityId: rawQuery.activityId || undefined,
  });
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Parameter filter tugas saya tidak valid."
    );
  }

  return listMyWorkspaceTasksByAuthorizedContext(
    { db, auth },
    {
      canUpdateTaskStatus: canManageActivities,
      activityId: parsed.data.activityId,
    }
  );
}
