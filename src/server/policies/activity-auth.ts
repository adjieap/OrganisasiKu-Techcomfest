import "server-only";
import { and, eq } from "drizzle-orm";
import { requireServerSession, type ServerSessionResult } from "@/lib/auth/session";
import { getDb, type DatabaseClient } from "@/lib/db";
import { activity } from "@/lib/db/activity-schema";
import { workspace, workspaceMember } from "@/lib/db/workspace-schema";
import { ForbiddenError, NotFoundError } from "@/lib/errors/app-error";
import {
  canUpdateWorkspaceSettings,
  requireWritableEventContext,
  resolveEventAuthorizedContext,
  type EventAuthorizedContext,
  type EventResourceRecord,
  type WorkspaceMemberContext,
  type WritableEventContext,
  type WritableWorkspaceContext,
} from "@/server/policies/base";
import {
  authorizeWorkspaceAdminWrite,
  authorizeWorkspaceRead,
  type WorkspaceAuthorizerDeps,
  type WorkspaceMembershipLookupRow,
} from "@/server/policies/workspace-auth";
import { isWorkspaceRole } from "@/types/domain";

export interface ActivityAuthorizerDeps extends WorkspaceAuthorizerDeps {
  readonly loadActivity?: (
    db: DatabaseClient,
    workspaceId: string,
    activityId: string
  ) => Promise<EventResourceRecord | null>;
}

async function defaultLoadMembership(
  db: DatabaseClient,
  userId: string,
  workspaceId: string
): Promise<WorkspaceMembershipLookupRow | null> {
  const rows = await db
    .select({
      workspaceId: workspace.id,
      workspaceMode: workspace.mode,
      memberRole: workspaceMember.role,
      memberStatus: workspaceMember.status,
    })
    .from(workspaceMember)
    .innerJoin(workspace, eq(workspaceMember.workspaceId, workspace.id))
    .where(
      and(
        eq(workspaceMember.userId, userId),
        eq(workspaceMember.workspaceId, workspaceId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

async function defaultLoadActivity(
  db: DatabaseClient,
  workspaceId: string,
  activityId: string
): Promise<EventResourceRecord | null> {
  const rows = await db
    .select({
      id: activity.id,
      workspaceId: activity.workspaceId,
      archivedAt: activity.archivedAt,
    })
    .from(activity)
    .where(
      and(eq(activity.id, activityId), eq(activity.workspaceId, workspaceId))
    )
    .limit(1);

  return rows[0] ?? null;
}

/**
 * Database-backed authorization boundary for listing activities within a workspace.
 *
 * Confirmed product rules:
 * - Active `admin_ketua_organisasi` (organization) and `ketua_panitia_independen`
 *   (independent) may read and manage workspace activities.
 * - Active `anggota_internal` in an `organization` workspace may read all
 *   activities in their organization workspace (read-only; cannot write).
 * - Independent workspace access remains strictly restricted: non-admin members
 *   do not receive workspace-wide activity access without explicit assignment.
 */
export async function authorizeActivityListRead(
  workspaceId: string,
  deps: ActivityAuthorizerDeps = {}
): Promise<{
  readonly db: DatabaseClient;
  readonly auth: WorkspaceMemberContext;
  readonly canManageActivities: boolean;
}> {
  const { db, auth } = await authorizeWorkspaceRead(workspaceId, deps);

  if (
    auth.workspaceMode === "independent" &&
    auth.role !== "ketua_panitia_independen"
  ) {
    throw new ForbiddenError(
      "You do not have permission to view activities in this independent workspace."
    );
  }

  return {
    db,
    auth,
    canManageActivities: canUpdateWorkspaceSettings(
      auth.role,
      auth.workspaceMode
    ),
  };
}

/**
 * Database-backed authorization boundary for creating an activity in a workspace.
 * Strictly requires active workspace administrative privileges.
 */
export async function authorizeActivityCreate(
  workspaceId: string,
  deps: ActivityAuthorizerDeps = {}
): Promise<{
  readonly db: DatabaseClient;
  readonly auth: WritableWorkspaceContext;
}> {
  return authorizeWorkspaceAdminWrite(workspaceId, deps);
}

/**
 * Database-backed authorization boundary for reading a single activity.
 *
 * Security invariants:
 * - Always checks active workspace membership FIRST so non-members receive a
 *   uniform 403 Forbidden (preventing cross-workspace activity ID enumeration).
 * - Scopes activity lookup strictly to `(workspaceId, activityId)`.
 * - Delegates final event-scoped access check to `resolveEventAuthorizedContext`.
 */
export async function authorizeActivityRead(
  workspaceId: string,
  activityId: string,
  deps: ActivityAuthorizerDeps = {}
): Promise<{
  readonly db: DatabaseClient;
  readonly auth: EventAuthorizedContext;
  readonly canManageActivities: boolean;
}> {
  const normalizedWorkspaceId = workspaceId.trim();
  const normalizedActivityId = activityId.trim();
  if (!normalizedWorkspaceId || !normalizedActivityId) {
    throw new ForbiddenError(
      "Valid workspace and activity identifiers are required."
    );
  }

  const session: ServerSessionResult = await (
    deps.requireSession ?? requireServerSession
  )();
  const db = (deps.getDatabase ?? getDb)();
  const loadMember = deps.loadMembership ?? defaultLoadMembership;
  const loadAct = deps.loadActivity ?? defaultLoadActivity;

  const membership = await loadMember(
    db,
    session.actor.userId,
    normalizedWorkspaceId
  );
  if (
    !membership ||
    membership.memberStatus !== "active" ||
    !isWorkspaceRole(membership.memberRole)
  ) {
    throw new ForbiddenError(
      "You do not have active access to the requested workspace."
    );
  }

  if (
    membership.workspaceMode === "independent" &&
    membership.memberRole !== "ketua_panitia_independen"
  ) {
    throw new ForbiddenError(
      "You do not have permission to access activities in this independent workspace."
    );
  }

  const eventRecord = await loadAct(
    db,
    membership.workspaceId,
    normalizedActivityId
  );
  if (!eventRecord) {
    throw new NotFoundError("Kegiatan tidak ditemukan.");
  }

  const auth = resolveEventAuthorizedContext({
    actor: session.actor,
    event: eventRecord,
    memberships: [
      {
        userId: session.actor.userId,
        workspaceId: membership.workspaceId,
        workspaceMode: membership.workspaceMode,
        role: membership.memberRole,
      },
    ],
    options: {
      allowOrgWideInternalRead: membership.workspaceMode === "organization",
    },
  });

  return {
    db,
    auth,
    canManageActivities: canUpdateWorkspaceSettings(
      membership.memberRole,
      membership.workspaceMode
    ),
  };
}

/**
 * Database-backed authorization boundary for editing or archiving an activity.
 *
 * Security invariants:
 * - Verifies active workspace administrative membership BEFORE revealing
 *   whether `activityId` exists (prevents ID enumeration by non-admins/outsiders).
 * - Enforces `archivedAt === null` through `requireWritableEventContext()`.
 * - Issues a sealed `WritableEventContext` (`WRITABLE_CONTEXT_SEAL`).
 */
export async function authorizeActivityWrite(
  workspaceId: string,
  activityId: string,
  deps: ActivityAuthorizerDeps = {}
): Promise<{
  readonly db: DatabaseClient;
  readonly auth: WritableEventContext;
}> {
  const normalizedWorkspaceId = workspaceId.trim();
  const normalizedActivityId = activityId.trim();
  if (!normalizedWorkspaceId || !normalizedActivityId) {
    throw new ForbiddenError(
      "Valid workspace and activity identifiers are required."
    );
  }

  const session = await (deps.requireSession ?? requireServerSession)();
  const db = (deps.getDatabase ?? getDb)();
  const loadMember = deps.loadMembership ?? defaultLoadMembership;
  const loadAct = deps.loadActivity ?? defaultLoadActivity;

  const membership = await loadMember(
    db,
    session.actor.userId,
    normalizedWorkspaceId
  );
  if (
    !membership ||
    membership.memberStatus !== "active" ||
    !isWorkspaceRole(membership.memberRole) ||
    !canUpdateWorkspaceSettings(membership.memberRole, membership.workspaceMode)
  ) {
    throw new ForbiddenError(
      "Active workspace administrative privileges are required to modify activities."
    );
  }

  const eventRecord = await loadAct(
    db,
    membership.workspaceId,
    normalizedActivityId
  );
  if (!eventRecord) {
    throw new NotFoundError("Kegiatan tidak ditemukan.");
  }

  const eventAuth = resolveEventAuthorizedContext({
    actor: session.actor,
    event: eventRecord,
    memberships: [
      {
        userId: session.actor.userId,
        workspaceId: membership.workspaceId,
        workspaceMode: membership.workspaceMode,
        role: membership.memberRole,
      },
    ],
  });

  const writableAuth = requireWritableEventContext(eventAuth);
  return { db, auth: writableAuth };
}
