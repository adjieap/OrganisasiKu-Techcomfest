import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { withTransaction, type DatabaseClient } from "@/lib/db";
import { user } from "@/lib/db/auth-schema";
import { workspace, workspaceMember } from "@/lib/db/workspace-schema";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors/app-error";
import {
  getInitialCreatorRoleForMode,
  type CreateWorkspacePayload,
  type UpdateWorkspaceSettingsPayload,
} from "@/lib/validation/workspace";
import {
  canUpdateWorkspaceSettings,
  isWorkspaceRoleCompatibleWithMode,
} from "@/server/policies/base";
import {
  assertVerifiedRepositoryContext,
  assertWritableRepositoryContext,
  type WorkspaceMemberRepositoryContext,
  type WritableWorkspaceRepositoryContext,
} from "@/server/repositories/base";
import { isWorkspaceRole, type AuthenticatedActor } from "@/types/domain";
import type { WorkspaceSummaryDTO } from "@/types/workspace";

export type { WorkspaceSummaryDTO };

function isUniqueViolationError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; cause?: unknown };
  if (candidate.code === "23505") return true;
  if (candidate.cause && typeof candidate.cause === "object") {
    return (candidate.cause as { code?: unknown }).code === "23505";
  }
  return false;
}

/**
 * Lists all workspaces where the authenticated actor holds an ACTIVE,
 * workspace-scoped membership compatible with the workspace mode.
 * Always scoped strictly by `session.actor.userId`, with both SQL-level and
 * TypeScript defense-in-depth filtering against unexpected/incompatible rows.
 */
export async function listWorkspacesForActor(
  db: DatabaseClient,
  actor: AuthenticatedActor
): Promise<WorkspaceSummaryDTO[]> {
  const rows = await db
    .select({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      mode: workspace.mode,
      description: workspace.description,
      activePeriod: workspace.activePeriod,
      role: workspaceMember.role,
      activeMemberCount: sql<number>`(SELECT count(*)::int FROM "workspace_member" wm WHERE wm."workspace_id" = ${workspace.id} AND wm."status" = 'active')`,
      createdByUserId: workspace.createdByUserId,
      creatorName: user.name,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    })
    .from(workspaceMember)
    .innerJoin(workspace, eq(workspaceMember.workspaceId, workspace.id))
    .innerJoin(user, eq(workspace.createdByUserId, user.id))
    .where(
      and(
        eq(workspaceMember.userId, actor.userId),
        eq(workspaceMember.status, "active"),
        or(
          and(
            eq(workspace.mode, "organization"),
            inArray(workspaceMember.role, [
              "admin_ketua_organisasi",
              "anggota_internal",
            ])
          ),
          and(
            eq(workspace.mode, "independent"),
            inArray(workspaceMember.role, [
              "ketua_panitia_independen",
              "anggota_internal",
            ])
          )
        )
      )
    )
    .orderBy(asc(workspace.createdAt));

  return rows
    .filter(
      (row) =>
        isWorkspaceRole(row.role) &&
        isWorkspaceRoleCompatibleWithMode(row.role, row.mode)
    )
    .map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      mode: row.mode,
      description: row.description,
      activePeriod: row.activePeriod,
      role: row.role,
      canManageSettings: canUpdateWorkspaceSettings(row.role, row.mode),
      activeMemberCount: Number(row.activeMemberCount ?? 1),
      createdByUserId: row.createdByUserId,
      creatorName: row.creatorName,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
}

/**
 * Creates a workspace and the creator's initial membership atomically in one
 * PostgreSQL transaction so an orphaned workspace can never exist.
 * The initial role is strictly derived from `input.mode` on the server.
 */
export async function createWorkspaceWithInitialMember(
  db: DatabaseClient,
  actor: AuthenticatedActor,
  input: CreateWorkspacePayload
): Promise<WorkspaceSummaryDTO> {
  const workspaceId = randomUUID();
  const membershipId = randomUUID();
  const initialRole = getInitialCreatorRoleForMode(input.mode);

  try {
    const created = await withTransaction(async (tx) => {
      const [insertedWorkspace] = await tx
        .insert(workspace)
        .values({
          id: workspaceId,
          name: input.name,
          slug: input.slug,
          mode: input.mode,
          description: input.description,
          activePeriod: input.activePeriod,
          createdByUserId: actor.userId,
        })
        .returning();

      if (!insertedWorkspace) {
        throw new Error("Workspace insert returned no record.");
      }

      await tx.insert(workspaceMember).values({
        id: membershipId,
        workspaceId: insertedWorkspace.id,
        userId: actor.userId,
        role: initialRole,
        status: "active",
        invitedByUserId: null,
      });

      return insertedWorkspace;
    }, db);

    return {
      id: created.id,
      name: created.name,
      slug: created.slug,
      mode: created.mode,
      description: created.description,
      activePeriod: created.activePeriod,
      role: initialRole,
      canManageSettings: canUpdateWorkspaceSettings(initialRole, created.mode),
      activeMemberCount: 1,
      createdByUserId: created.createdByUserId,
      creatorName: actor.name,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  } catch (error) {
    if (isUniqueViolationError(error)) {
      throw new ConflictError(
        "Slug ruang kerja sudah digunakan. Gunakan slug yang berbeda."
      );
    }
    throw error;
  }
}

/**
 * Fetches workspace details scoped strictly to the policy-verified workspace ID.
 */
export async function getWorkspaceByAuthorizedContext(
  ctx: WorkspaceMemberRepositoryContext
): Promise<WorkspaceSummaryDTO> {
  assertVerifiedRepositoryContext(ctx, "workspace_member");

  const rows = await ctx.db
    .select({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      mode: workspace.mode,
      description: workspace.description,
      activePeriod: workspace.activePeriod,
      activeMemberCount: sql<number>`(SELECT count(*)::int FROM "workspace_member" wm WHERE wm."workspace_id" = ${workspace.id} AND wm."status" = 'active')`,
      createdByUserId: workspace.createdByUserId,
      creatorName: user.name,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    })
    .from(workspace)
    .innerJoin(user, eq(workspace.createdByUserId, user.id))
    .where(eq(workspace.id, ctx.auth.workspaceId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new NotFoundError("Ruang kerja tidak ditemukan.");
  }

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    mode: row.mode,
    description: row.description,
    activePeriod: row.activePeriod,
    role: ctx.auth.role,
    canManageSettings: ctx.auth.canManageSettings,
    activeMemberCount: Number(row.activeMemberCount ?? 1),
    createdByUserId: row.createdByUserId,
    creatorName: row.creatorName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Updates basic workspace settings inside a transaction that re-verifies active
 * administrative membership (reducing TOCTOU exposure).
 */
export async function updateWorkspaceSettingsByAuthorizedContext(
  ctx: WritableWorkspaceRepositoryContext,
  input: UpdateWorkspaceSettingsPayload
): Promise<WorkspaceSummaryDTO> {
  assertWritableRepositoryContext(ctx, "workspace");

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

    const [updated] = await tx
      .update(workspace)
      .set({
        name: input.name,
        description: input.description,
        activePeriod: input.activePeriod,
        updatedAt: sql`now()`,
      })
      .where(eq(workspace.id, ctx.auth.workspaceId))
      .returning();

    if (!updated) {
      throw new NotFoundError("Ruang kerja tidak ditemukan.");
    }

    const [creator] = await tx
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, updated.createdByUserId))
      .limit(1);

    const [countRow] = await tx
      .select({
        activeMemberCount: sql<number>`count(*)::int`,
      })
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, updated.id),
          eq(workspaceMember.status, "active")
        )
      );

    return {
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      mode: updated.mode,
      description: updated.description,
      activePeriod: updated.activePeriod,
      role: ctx.auth.role,
      canManageSettings: true,
      activeMemberCount: Number(countRow?.activeMemberCount ?? 1),
      createdByUserId: updated.createdByUserId,
      creatorName: creator?.name ?? ctx.auth.actor.name,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }, ctx.db);
}
