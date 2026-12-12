import "server-only";
import { and, eq } from "drizzle-orm";
import { requireServerSession, type ServerSessionResult } from "@/lib/auth/session";
import { getDb, type DatabaseClient } from "@/lib/db";
import { workspace, workspaceMember } from "@/lib/db/workspace-schema";
import { ForbiddenError } from "@/lib/errors/app-error";
import {
  requireWritableWorkspaceContext,
  resolveWorkspaceAuthorizedContext,
  resolveWorkspaceMemberContext,
  type WorkspaceMemberContext,
  type WritableWorkspaceContext,
} from "@/server/policies/base";
import {
  isWorkspaceRole,
  type MembershipStatus,
  type WorkspaceMode,
  type WorkspaceRole,
} from "@/types/domain";

export interface WorkspaceMembershipLookupRow {
  readonly workspaceId: string;
  readonly workspaceMode: WorkspaceMode;
  readonly memberRole: WorkspaceRole;
  readonly memberStatus: MembershipStatus;
}

export interface WorkspaceAuthorizerDeps {
  readonly requireSession?: () => Promise<ServerSessionResult>;
  readonly getDatabase?: () => DatabaseClient;
  readonly loadMembership?: (
    db: DatabaseClient,
    userId: string,
    workspaceId: string
  ) => Promise<WorkspaceMembershipLookupRow | null>;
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

/**
 * Database-backed authorization boundary for reading a workspace.
 *
 * Security invariants:
 * - Always resolves actor from `requireServerSession()` (never trusts client userId).
 * - Always queries PostgreSQL directly for active membership in `workspaceId`.
 * - Fails closed (`ForbiddenError`) when unassociated, inactive, revoked, or
 *   when workspace mode and role are incompatible.
 */
export async function authorizeWorkspaceRead(
  workspaceId: string,
  deps: WorkspaceAuthorizerDeps = {}
): Promise<{
  readonly db: DatabaseClient;
  readonly auth: WorkspaceMemberContext;
}> {
  const normalizedId = workspaceId.trim();
  if (!normalizedId) {
    throw new ForbiddenError("A valid workspace identifier is required.");
  }

  const session = await (deps.requireSession ?? requireServerSession)();
  const db = (deps.getDatabase ?? getDb)();
  const load = deps.loadMembership ?? defaultLoadMembership;

  const membership = await load(db, session.actor.userId, normalizedId);
  if (!membership) {
    throw new ForbiddenError(
      "You do not have active access to the requested workspace."
    );
  }

  const auth = resolveWorkspaceMemberContext({
    actor: session.actor,
    workspaceId: membership.workspaceId,
    workspaceMode: membership.workspaceMode,
    role: membership.memberRole,
    membershipStatus: membership.memberStatus,
  });

  return { db, auth };
}

/**
 * Database-backed authorization boundary for workspace-level administrative
 * mutations (e.g. editing workspace settings).
 *
 * Strictly permits active `admin_ketua_organisasi` (organization mode) or
 * active `ketua_panitia_independen` (independent mode) loaded from PostgreSQL.
 */
export async function authorizeWorkspaceAdminWrite(
  workspaceId: string,
  deps: WorkspaceAuthorizerDeps = {}
): Promise<{
  readonly db: DatabaseClient;
  readonly auth: WritableWorkspaceContext;
}> {
  const normalizedId = workspaceId.trim();
  if (!normalizedId) {
    throw new ForbiddenError("A valid workspace identifier is required.");
  }

  const session = await (deps.requireSession ?? requireServerSession)();
  const db = (deps.getDatabase ?? getDb)();
  const load = deps.loadMembership ?? defaultLoadMembership;

  const membership = await load(db, session.actor.userId, normalizedId);
  if (
    !membership ||
    membership.memberStatus !== "active" ||
    !isWorkspaceRole(membership.memberRole)
  ) {
    throw new ForbiddenError(
      "Active workspace administrative privileges are required."
    );
  }

  const workspaceAuth = resolveWorkspaceAuthorizedContext({
    actor: session.actor,
    workspaceId: membership.workspaceId,
    workspaceMode: membership.workspaceMode,
    memberships: [
      {
        userId: session.actor.userId,
        workspaceId: membership.workspaceId,
        workspaceMode: membership.workspaceMode,
        role: membership.memberRole,
      },
    ],
  });

  const writableAuth = requireWritableWorkspaceContext(workspaceAuth);
  return { db, auth: writableAuth };
}
