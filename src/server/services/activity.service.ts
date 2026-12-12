import "server-only";
import { ValidationError } from "@/lib/errors/app-error";
import {
  activityListQuerySchema,
  createActivitySchema,
  updateActivitySchema,
} from "@/lib/validation/activity";
import {
  authorizeActivityCreate,
  authorizeActivityListRead,
  authorizeActivityRead,
  authorizeActivityWrite,
  type ActivityAuthorizerDeps,
} from "@/server/policies/activity-auth";
import {
  archiveActivityByAuthorizedContext,
  createActivityByAuthorizedContext,
  getActivityByAuthorizedContext,
  listActivitiesByAuthorizedContext,
  updateActivityByAuthorizedContext,
} from "@/server/repositories/activity.repository";
import type { ActivitySummaryDTO } from "@/types/activity";

export type ActivityServiceDeps = ActivityAuthorizerDeps;

export async function listWorkspaceActivities(
  workspaceId: string,
  rawQuery: Record<string, string | undefined> = {},
  deps: ActivityServiceDeps = {}
): Promise<ActivitySummaryDTO[]> {
  const { db, auth, canManageActivities } = await authorizeActivityListRead(
    workspaceId,
    deps
  );

  const parsed = activityListQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    const firstMessage =
      parsed.error.issues[0]?.message ?? "Parameter filter kegiatan tidak valid.";
    throw new ValidationError(firstMessage);
  }

  return listActivitiesByAuthorizedContext(
    { db, auth },
    canManageActivities,
    parsed.data
  );
}

export async function createWorkspaceActivity(
  workspaceId: string,
  rawInput: unknown,
  deps: ActivityServiceDeps = {}
): Promise<ActivitySummaryDTO> {
  const ctx = await authorizeActivityCreate(workspaceId, deps);

  const parsed = createActivitySchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstMessage =
      parsed.error.issues[0]?.message ?? "Data kegiatan tidak valid.";
    throw new ValidationError(firstMessage);
  }

  return createActivityByAuthorizedContext(ctx, parsed.data);
}

export async function getAuthorizedActivity(
  workspaceId: string,
  activityId: string,
  deps: ActivityServiceDeps = {}
): Promise<ActivitySummaryDTO> {
  const { db, auth, canManageActivities } = await authorizeActivityRead(
    workspaceId,
    activityId,
    deps
  );
  return getActivityByAuthorizedContext({ db, auth }, canManageActivities);
}

export async function updateAuthorizedActivity(
  workspaceId: string,
  activityId: string,
  rawInput: unknown,
  deps: ActivityServiceDeps = {}
): Promise<ActivitySummaryDTO> {
  const ctx = await authorizeActivityWrite(workspaceId, activityId, deps);

  const parsed = updateActivitySchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstMessage =
      parsed.error.issues[0]?.message ?? "Data pembaruan kegiatan tidak valid.";
    throw new ValidationError(firstMessage);
  }

  return updateActivityByAuthorizedContext(ctx, parsed.data);
}

export async function archiveAuthorizedActivity(
  workspaceId: string,
  activityId: string,
  deps: ActivityServiceDeps = {}
): Promise<ActivitySummaryDTO> {
  const ctx = await authorizeActivityWrite(workspaceId, activityId, deps);
  return archiveActivityByAuthorizedContext(ctx);
}
