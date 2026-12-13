import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, isNull, ne, or, sql } from "drizzle-orm";
import { withTransaction } from "@/lib/db";
import { activity, type ActivityRow } from "@/lib/db/activity-schema";
import { user } from "@/lib/db/auth-schema";
import { workspaceMember } from "@/lib/db/workspace-schema";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import type {
  CreateActivityPayload,
  UpdateActivityPayload,
} from "@/lib/validation/activity";
import {
  assertVerifiedRepositoryContext,
  assertWritableRepositoryContext,
  type EventRepositoryContext,
  type WorkspaceMemberRepositoryContext,
  type WritableEventRepositoryContext,
  type WritableWorkspaceRepositoryContext,
} from "@/server/repositories/base";
import { getReadableDocumentVisibilitiesForRole } from "@/server/repositories/document.repository";
import { getTodayJakartaIsoDate } from "@/server/repositories/task.repository";
import type { ActivityListQuery, ActivitySummaryDTO } from "@/types/activity";
import {
  isEditableActivityStatus,
  isWorkspaceRole,
} from "@/types/domain";
import { computeEventHealthSummary } from "@/types/task";

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function toActivitySummaryDTO(
  row: ActivityRow,
  creatorName: string,
  canManageActivities: boolean,
  aggregates?: {
    readonly divisionCount?: number;
    readonly documentCount?: number;
    readonly totalNonCancelledTasks?: number;
    readonly completedTasks?: number;
    readonly cancelledTasks?: number;
    readonly overdueTasks?: number;
  }
): ActivitySummaryDTO {
  const isArchived = row.archivedAt !== null || row.status === "archived";
  const writable = canManageActivities && !isArchived;

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    description: row.description,
    period: row.period,
    location: row.location,
    chairName: row.chairName,
    status: row.status,
    startDate: row.startDate,
    endDate: row.endDate,
    isArchived,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    archivedByUserId: row.archivedByUserId,
    canEdit: writable,
    canArchive: writable,
    divisionCount: Number(aggregates?.divisionCount ?? 0),
    documentCount: Number(aggregates?.documentCount ?? 0),
    health: computeEventHealthSummary({
      totalNonCancelledTasks: Number(aggregates?.totalNonCancelledTasks ?? 0),
      completedTasks: Number(aggregates?.completedTasks ?? 0),
      cancelledTasks: Number(aggregates?.cancelledTasks ?? 0),
      overdueTasks: isArchived ? 0 : Number(aggregates?.overdueTasks ?? 0),
    }),
    createdByUserId: row.createdByUserId,
    creatorName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Lists activities strictly scoped to the verified workspace context.
 * Supports optional status, period metadata, and safe escaped text search.
 */
export async function listActivitiesByAuthorizedContext(
  ctx: WorkspaceMemberRepositoryContext,
  canManageActivities: boolean,
  query: ActivityListQuery = {}
): Promise<ActivitySummaryDTO[]> {
  assertVerifiedRepositoryContext(ctx, "workspace_member");

  const conditions = [eq(activity.workspaceId, ctx.auth.workspaceId)];

  if (query.status) {
    conditions.push(eq(activity.status, query.status));
  }
  if (query.period) {
    conditions.push(eq(activity.period, query.period));
  }
  if (query.q) {
    const pattern = `%${escapeIlikePattern(query.q)}%`;
    const searchPredicate = or(
      ilike(activity.title, pattern),
      ilike(activity.chairName, pattern),
      ilike(activity.location, pattern),
      ilike(activity.period, pattern),
      ilike(activity.description, pattern)
    );
    if (searchPredicate) {
      conditions.push(searchPredicate);
    }
  }

  const todayIso = getTodayJakartaIsoDate();
  const visibleDocScopes = getReadableDocumentVisibilitiesForRole(ctx.auth.role);
  const visibilitySqlList = sql.join(
    visibleDocScopes.map((v) => sql`${v}`),
    sql`, `
  );

  const rows = await ctx.db
    .select({
      activity,
      creatorName: user.name,
      divisionCount: sql<number>`(SELECT count(*)::int FROM "activity_division" d WHERE d."activity_id" = ${activity.id})`,
      documentCount: sql<number>`(SELECT count(*)::int FROM "activity_document" doc WHERE doc."activity_id" = ${activity.id} AND doc."visibility"::text IN (${visibilitySqlList}))`,
      totalNonCancelledTasks: sql<number>`(SELECT count(*)::int FROM "activity_task" t WHERE t."activity_id" = ${activity.id} AND t."status" <> 'cancelled')`,
      completedTasks: sql<number>`(SELECT count(*)::int FROM "activity_task" t WHERE t."activity_id" = ${activity.id} AND t."status" = 'done')`,
      cancelledTasks: sql<number>`(SELECT count(*)::int FROM "activity_task" t WHERE t."activity_id" = ${activity.id} AND t."status" = 'cancelled')`,
      overdueTasks: sql<number>`(SELECT count(*)::int FROM "activity_task" t WHERE t."activity_id" = ${activity.id} AND t."status" NOT IN ('done', 'cancelled') AND t."due_date" < ${todayIso}::date)`,
    })
    .from(activity)
    .innerJoin(user, eq(activity.createdByUserId, user.id))
    .where(and(...conditions))
    .orderBy(desc(activity.createdAt));

  return rows.map((row) =>
    toActivitySummaryDTO(row.activity, row.creatorName, canManageActivities, row)
  );
}

/**
 * Fetches a single activity strictly scoped to the verified event context.
 */
export async function getActivityByAuthorizedContext(
  ctx: EventRepositoryContext,
  canManageActivities: boolean
): Promise<ActivitySummaryDTO> {
  assertVerifiedRepositoryContext(ctx, "event");

  const todayIso = getTodayJakartaIsoDate();
  const visibleDocScopes = getReadableDocumentVisibilitiesForRole(ctx.auth.role);
  const visibilitySqlList = sql.join(
    visibleDocScopes.map((v) => sql`${v}`),
    sql`, `
  );

  const rows = await ctx.db
    .select({
      activity,
      creatorName: user.name,
      divisionCount: sql<number>`(SELECT count(*)::int FROM "activity_division" d WHERE d."activity_id" = ${activity.id})`,
      documentCount: sql<number>`(SELECT count(*)::int FROM "activity_document" doc WHERE doc."activity_id" = ${activity.id} AND doc."visibility"::text IN (${visibilitySqlList}))`,
      totalNonCancelledTasks: sql<number>`(SELECT count(*)::int FROM "activity_task" t WHERE t."activity_id" = ${activity.id} AND t."status" <> 'cancelled')`,
      completedTasks: sql<number>`(SELECT count(*)::int FROM "activity_task" t WHERE t."activity_id" = ${activity.id} AND t."status" = 'done')`,
      cancelledTasks: sql<number>`(SELECT count(*)::int FROM "activity_task" t WHERE t."activity_id" = ${activity.id} AND t."status" = 'cancelled')`,
      overdueTasks: sql<number>`(SELECT count(*)::int FROM "activity_task" t WHERE t."activity_id" = ${activity.id} AND t."status" NOT IN ('done', 'cancelled') AND t."due_date" < ${todayIso}::date)`,
    })
    .from(activity)
    .innerJoin(user, eq(activity.createdByUserId, user.id))
    .where(
      and(
        eq(activity.id, ctx.auth.eventId),
        eq(activity.workspaceId, ctx.auth.workspaceId)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new NotFoundError("Kegiatan tidak ditemukan.");
  }

  return toActivitySummaryDTO(
    row.activity,
    row.creatorName,
    canManageActivities,
    row
  );
}

/**
 * Creates a new editable (non-archived) activity inside a transaction that
 * re-verifies active workspace administrative membership (TOCTOU protection).
 */
export async function createActivityByAuthorizedContext(
  ctx: WritableWorkspaceRepositoryContext,
  input: CreateActivityPayload
): Promise<ActivitySummaryDTO> {
  assertWritableRepositoryContext(ctx, "workspace");

  if (!isEditableActivityStatus(input.status)) {
    throw new ValidationError(
      "Kegiatan baru tidak dapat dibuat langsung dengan status diarsipkan."
    );
  }

  const activityId = randomUUID();

  return withTransaction(async (tx) => {
    const activeAdmin = await tx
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

    if (!activeAdmin[0]) {
      throw new ForbiddenError(
        "Workspace administrative membership is no longer active."
      );
    }

    const [inserted] = await tx
      .insert(activity)
      .values({
        id: activityId,
        workspaceId: ctx.auth.workspaceId,
        title: input.title,
        description: input.description,
        period: input.period,
        location: input.location,
        chairName: input.chairName,
        status: input.status,
        startDate: input.startDate,
        endDate: input.endDate,
        archivedAt: null,
        archivedByUserId: null,
        createdByUserId: ctx.auth.actor.userId,
      })
      .returning();

    if (!inserted) {
      throw new Error("Activity insert returned no record.");
    }

    return toActivitySummaryDTO(inserted, ctx.auth.actor.name, true);
  }, ctx.db);
}

/**
 * Updates editable fields of a non-archived activity inside a transaction.
 *
 * Mandatory archive security guarantees:
 * - Re-verifies active workspace administrative membership inside the transaction.
 * - Rejects any non-editable status (never transitions to/from `archived` here).
 * - Executes an atomic conditional UPDATE requiring BOTH `archived_at IS NULL`
 *   AND `status <> 'archived'` so concurrent archive requests cannot be bypassed
 *   or overwritten.
 */
export async function updateActivityByAuthorizedContext(
  ctx: WritableEventRepositoryContext,
  input: UpdateActivityPayload
): Promise<ActivitySummaryDTO> {
  assertWritableRepositoryContext(ctx, "event");

  if (!isEditableActivityStatus(input.status)) {
    throw new ValidationError(
      "Status kegiatan tidak dapat diubah menjadi diarsipkan melalui pembaruan biasa."
    );
  }

  if (!isWorkspaceRole(ctx.auth.role)) {
    throw new ForbiddenError(
      "Active workspace administrative privileges are required to modify activities."
    );
  }
  const verifiedAdminRole = ctx.auth.role;

  return withTransaction(async (tx) => {
    const activeAdmin = await tx
      .select({ id: workspaceMember.id })
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, ctx.auth.workspaceId),
          eq(workspaceMember.userId, ctx.auth.actor.userId),
          eq(workspaceMember.role, verifiedAdminRole),
          eq(workspaceMember.status, "active")
        )
      )
      .limit(1);

    if (!activeAdmin[0]) {
      throw new ForbiddenError(
        "Workspace administrative membership is no longer active."
      );
    }

    const [updated] = await tx
      .update(activity)
      .set({
        title: input.title,
        description: input.description,
        period: input.period,
        location: input.location,
        chairName: input.chairName,
        status: input.status,
        startDate: input.startDate,
        endDate: input.endDate,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(activity.id, ctx.auth.eventId),
          eq(activity.workspaceId, ctx.auth.workspaceId),
          isNull(activity.archivedAt),
          ne(activity.status, "archived")
        )
      )
      .returning();

    if (!updated) {
      const [current] = await tx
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

      if (!current) {
        throw new NotFoundError("Kegiatan tidak ditemukan.");
      }

      if (current.archivedAt !== null || current.status === "archived") {
        throw new ForbiddenError(
          "Archived events are read-only and cannot be modified."
        );
      }

      throw new ForbiddenError(
        "Unable to update activity because its archive state changed."
      );
    }

    const [creator] = await tx
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, updated.createdByUserId))
      .limit(1);

    return toActivitySummaryDTO(
      updated,
      creator?.name ?? ctx.auth.actor.name,
      true
    );
  }, ctx.db);
}

/**
 * Irreversibly archives an activity using an atomic conditional UPDATE.
 *
 * Mandatory archive security guarantees:
 * - Re-verifies active workspace administrative membership inside the transaction.
 * - Conditional UPDATE requires BOTH `archived_at IS NULL` AND `status <> 'archived'`
 *   so concurrent archive calls never overwrite `archived_at` / `archived_by_user_id`.
 * - Fails closed with `ForbiddenError` if the activity is already archived.
 */
export async function archiveActivityByAuthorizedContext(
  ctx: WritableEventRepositoryContext
): Promise<ActivitySummaryDTO> {
  assertWritableRepositoryContext(ctx, "event");

  if (!isWorkspaceRole(ctx.auth.role)) {
    throw new ForbiddenError(
      "Active workspace administrative privileges are required to modify activities."
    );
  }
  const verifiedAdminRole = ctx.auth.role;

  return withTransaction(async (tx) => {
    const activeAdmin = await tx
      .select({ id: workspaceMember.id })
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, ctx.auth.workspaceId),
          eq(workspaceMember.userId, ctx.auth.actor.userId),
          eq(workspaceMember.role, verifiedAdminRole),
          eq(workspaceMember.status, "active")
        )
      )
      .limit(1);

    if (!activeAdmin[0]) {
      throw new ForbiddenError(
        "Workspace administrative membership is no longer active."
      );
    }

    const [archived] = await tx
      .update(activity)
      .set({
        status: "archived",
        archivedAt: sql`now()`,
        archivedByUserId: ctx.auth.actor.userId,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(activity.id, ctx.auth.eventId),
          eq(activity.workspaceId, ctx.auth.workspaceId),
          isNull(activity.archivedAt),
          ne(activity.status, "archived")
        )
      )
      .returning();

    if (!archived) {
      const [current] = await tx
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

      if (!current) {
        throw new NotFoundError("Kegiatan tidak ditemukan.");
      }

      throw new ForbiddenError(
        "Archived events are read-only and cannot be archived again."
      );
    }

    const [creator] = await tx
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, archived.createdByUserId))
      .limit(1);

    return toActivitySummaryDTO(
      archived,
      creator?.name ?? ctx.auth.actor.name,
      true
    );
  }, ctx.db);
}
