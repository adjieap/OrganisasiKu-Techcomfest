import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { withTransaction, type DatabaseClient } from "@/lib/db";
import { user } from "@/lib/db/auth-schema";
import {
  workspaceInvitation,
  type WorkspaceInvitationRow,
} from "@/lib/db/invitation-schema";
import { workspace, workspaceMember } from "@/lib/db/workspace-schema";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/errors/app-error";
import type {
  CreateWorkspaceInvitationPayload,
  UpdateWorkspaceMemberPayload,
} from "@/lib/validation/member";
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
import type {
  AuthenticatedActor,
  InvitationStatus,
} from "@/types/domain";
import type {
  AcceptedInvitationResultDTO,
  InvitationPreviewDTO,
  WorkspaceInvitationDTO,
  WorkspaceMemberDTO,
} from "@/types/member";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function generateRawInvitationToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInvitationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function maskEmailForPreview(email: string): string {
  const normalized = email.trim().toLowerCase();
  const [localPart, domainPart] = normalized.split("@");
  if (!localPart || !domainPart) return "***";
  if (localPart.length <= 2) {
    return `${localPart[0] ?? "*"}***@${domainPart}`;
  }
  return `${localPart.slice(0, 2)}***@${domainPart}`;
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

function resolveEffectiveInvitationStatus(
  row: Pick<WorkspaceInvitationRow, "status" | "expiresAt">,
  nowMs = Date.now()
): { status: InvitationStatus; isExpired: boolean } {
  const isExpired =
    row.status === "expired" ||
    (row.status === "pending" && row.expiresAt.getTime() <= nowMs);
  const status: InvitationStatus =
    row.status === "pending" && isExpired ? "expired" : row.status;
  return { status, isExpired };
}

function toInvitationDTO(
  row: WorkspaceInvitationRow,
  invitedByName: string
): WorkspaceInvitationDTO {
  const { status, isExpired } = resolveEffectiveInvitationStatus(row);
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    email: row.email,
    role: row.role,
    status,
    isExpired,
    invitedByUserId: row.invitedByUserId,
    invitedByName,
    acceptedByUserId: row.acceptedByUserId,
    expiresAt: row.expiresAt.toISOString(),
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Lists workspace members scoped strictly to the policy-verified workspace.
 * Non-admin members only see `active` members; workspace admins see all
 * membership states (`active`, `inactive`, `revoked`).
 */
export async function listMembersByAuthorizedContext(
  ctx: WorkspaceMemberRepositoryContext
): Promise<WorkspaceMemberDTO[]> {
  assertVerifiedRepositoryContext(ctx, "workspace_member");

  const inviter = alias(user, "inviter");
  const conditions = [eq(workspaceMember.workspaceId, ctx.auth.workspaceId)];
  if (!ctx.auth.canManageSettings) {
    conditions.push(eq(workspaceMember.status, "active"));
  }

  const rows = await ctx.db
    .select({
      id: workspaceMember.id,
      workspaceId: workspaceMember.workspaceId,
      userId: workspaceMember.userId,
      name: user.name,
      email: user.email,
      role: workspaceMember.role,
      status: workspaceMember.status,
      invitedByUserId: workspaceMember.invitedByUserId,
      invitedByName: inviter.name,
      createdAt: workspaceMember.createdAt,
      updatedAt: workspaceMember.updatedAt,
    })
    .from(workspaceMember)
    .innerJoin(user, eq(workspaceMember.userId, user.id))
    .leftJoin(inviter, eq(workspaceMember.invitedByUserId, inviter.id))
    .where(and(...conditions))
    .orderBy(asc(workspaceMember.createdAt));

  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    invitedByUserId: row.invitedByUserId,
    invitedByName: row.invitedByName ?? null,
    isCurrentUser: row.userId === ctx.auth.actor.userId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/**
 * Updates a workspace member's role and/or status inside an interactive
 * PostgreSQL transaction with strict governance invariants:
 * - TOCTOU re-check that actor is still an active workspace admin.
 * - Blocks self-modification (prevents self-elevation or self-lockout).
 * - Enforces role compatibility with `workspaceMode`.
 * - Enforces Last-Admin Lock: workspace must always retain at least 1 active admin.
 */
export async function updateMemberByAuthorizedContext(
  ctx: WritableWorkspaceRepositoryContext,
  memberId: string,
  input: UpdateWorkspaceMemberPayload
): Promise<WorkspaceMemberDTO> {
  assertWritableRepositoryContext(ctx, "workspace");

  if (
    input.role !== undefined &&
    !isWorkspaceRoleCompatibleWithMode(input.role, ctx.auth.workspaceMode)
  ) {
    throw new ForbiddenError(
      "Peran yang dipilih tidak sesuai dengan mode ruang kerja ini."
    );
  }

  return withTransaction(async (tx) => {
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

    const [target] = await tx
      .select({
        id: workspaceMember.id,
        workspaceId: workspaceMember.workspaceId,
        userId: workspaceMember.userId,
        role: workspaceMember.role,
        status: workspaceMember.status,
        invitedByUserId: workspaceMember.invitedByUserId,
        name: user.name,
        email: user.email,
      })
      .from(workspaceMember)
      .innerJoin(user, eq(workspaceMember.userId, user.id))
      .where(
        and(
          eq(workspaceMember.id, memberId),
          eq(workspaceMember.workspaceId, ctx.auth.workspaceId)
        )
      )
      .limit(1);

    if (!target) {
      throw new NotFoundError("Anggota ruang kerja tidak ditemukan.");
    }

    if (target.userId === ctx.auth.actor.userId) {
      throw new ForbiddenError(
        "Anda tidak dapat mengubah peran atau status keanggotaan Anda sendiri."
      );
    }

    const nextRole = input.role ?? target.role;
    const nextStatus = input.status ?? target.status;

    if (!isWorkspaceRoleCompatibleWithMode(nextRole, ctx.auth.workspaceMode)) {
      throw new ForbiddenError(
        "Peran yang dipilih tidak sesuai dengan mode ruang kerja ini."
      );
    }

    const wasActiveAdmin =
      target.status === "active" &&
      canUpdateWorkspaceSettings(target.role, ctx.auth.workspaceMode);
    const remainsActiveAdmin =
      nextStatus === "active" &&
      canUpdateWorkspaceSettings(nextRole, ctx.auth.workspaceMode);

    if (wasActiveAdmin && !remainsActiveAdmin) {
      const adminRole =
        ctx.auth.workspaceMode === "organization"
          ? "admin_ketua_organisasi"
          : "ketua_panitia_independen";
      const activeAdmins = await tx
        .select({ id: workspaceMember.id })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, ctx.auth.workspaceId),
            eq(workspaceMember.role, adminRole),
            eq(workspaceMember.status, "active")
          )
        );
      if (activeAdmins.length <= 1) {
        throw new ConflictError(
          "Ruang kerja harus memiliki minimal satu admin aktif."
        );
      }
    }

    const [updated] = await tx
      .update(workspaceMember)
      .set({
        role: nextRole,
        status: nextStatus,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(workspaceMember.id, target.id),
          eq(workspaceMember.workspaceId, ctx.auth.workspaceId)
        )
      )
      .returning();

    if (!updated) {
      throw new NotFoundError("Anggota ruang kerja tidak ditemukan.");
    }

    let invitedByName: string | null = null;
    if (updated.invitedByUserId) {
      const [inv] = await tx
        .select({ name: user.name })
        .from(user)
        .where(eq(user.id, updated.invitedByUserId))
        .limit(1);
      invitedByName = inv?.name ?? null;
    }

    return {
      id: updated.id,
      workspaceId: updated.workspaceId,
      userId: updated.userId,
      name: target.name,
      email: target.email,
      role: updated.role,
      status: updated.status,
      invitedByUserId: updated.invitedByUserId,
      invitedByName,
      isCurrentUser: false,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }, ctx.db);
}

/**
 * Lists invitations for a workspace (admin-only). Never returns token hashes.
 */
export async function listInvitationsByAuthorizedContext(
  ctx: WritableWorkspaceRepositoryContext
): Promise<WorkspaceInvitationDTO[]> {
  assertWritableRepositoryContext(ctx, "workspace");

  const rows = await ctx.db
    .select({
      invitation: workspaceInvitation,
      invitedByName: user.name,
    })
    .from(workspaceInvitation)
    .innerJoin(user, eq(workspaceInvitation.invitedByUserId, user.id))
    .where(eq(workspaceInvitation.workspaceId, ctx.auth.workspaceId))
    .orderBy(desc(workspaceInvitation.createdAt));

  return rows.map((row) => toInvitationDTO(row.invitation, row.invitedByName));
}

/**
 * Creates a single-use, email-bound workspace invitation (7-day TTL) storing
 * only the SHA-256 hash of the token in PostgreSQL.
 */
export async function createInvitationByAuthorizedContext(
  ctx: WritableWorkspaceRepositoryContext,
  input: CreateWorkspaceInvitationPayload
): Promise<{
  readonly invitation: WorkspaceInvitationDTO;
  readonly rawToken: string;
  readonly workspaceName: string;
}> {
  assertWritableRepositoryContext(ctx, "workspace");

  const normalizedEmail = input.email.trim().toLowerCase();
  if (!isWorkspaceRoleCompatibleWithMode(input.role, ctx.auth.workspaceMode)) {
    throw new ForbiddenError(
      "Peran undangan tidak sesuai dengan mode ruang kerja ini."
    );
  }

  if (normalizedEmail === ctx.auth.actor.email.trim().toLowerCase()) {
    throw new ConflictError(
      "Anda sudah menjadi anggota aktif ruang kerja ini."
    );
  }

  const rawToken = generateRawInvitationToken();
  const tokenHash = hashInvitationToken(rawToken);
  const invitationId = randomUUID();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

  try {
    return await withTransaction(async (tx) => {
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

      const [wsRow] = await tx
        .select({ id: workspace.id, name: workspace.name })
        .from(workspace)
        .where(eq(workspace.id, ctx.auth.workspaceId))
        .limit(1);

      if (!wsRow) {
        throw new NotFoundError("Ruang kerja tidak ditemukan.");
      }

      // Reject if target email is already an active member of this workspace
      const existingActive = await tx
        .select({ id: workspaceMember.id })
        .from(workspaceMember)
        .innerJoin(user, eq(workspaceMember.userId, user.id))
        .where(
          and(
            eq(workspaceMember.workspaceId, ctx.auth.workspaceId),
            eq(workspaceMember.status, "active"),
            sql`lower(${user.email}) = ${normalizedEmail}`
          )
        )
        .limit(1);

      if (existingActive[0]) {
        throw new ConflictError(
          "Pengguna dengan email tersebut sudah menjadi anggota aktif ruang kerja ini."
        );
      }

      // Mark any already-expired pending invitations for this email as `expired`
      // so the partial unique index allows issuing a fresh invitation cleanly.
      await tx
        .update(workspaceInvitation)
        .set({
          status: "expired",
          updatedAt: sql`now()`,
        })
        .where(
          and(
            eq(workspaceInvitation.workspaceId, ctx.auth.workspaceId),
            eq(workspaceInvitation.email, normalizedEmail),
            eq(workspaceInvitation.status, "pending"),
            lte(workspaceInvitation.expiresAt, sql`now()`)
          )
        );

      const [inserted] = await tx
        .insert(workspaceInvitation)
        .values({
          id: invitationId,
          workspaceId: ctx.auth.workspaceId,
          email: normalizedEmail,
          role: input.role,
          tokenHash,
          status: "pending",
          invitedByUserId: ctx.auth.actor.userId,
          acceptedByUserId: null,
          expiresAt,
          acceptedAt: null,
          revokedAt: null,
        })
        .returning();

      if (!inserted) {
        throw new Error("Invitation insert returned no record.");
      }

      return {
        invitation: toInvitationDTO(inserted, ctx.auth.actor.name),
        rawToken,
        workspaceName: wsRow.name,
      };
    }, ctx.db);
  } catch (error) {
    if (isUniqueViolationError(error)) {
      throw new ConflictError(
        "Undangan aktif untuk email tersebut sudah ada. Batalkan undangan sebelumnya jika ingin membuat tautan baru."
      );
    }
    throw error;
  }
}

/**
 * Atomically revokes a pending workspace invitation.
 */
export async function revokeInvitationByAuthorizedContext(
  ctx: WritableWorkspaceRepositoryContext,
  invitationId: string
): Promise<WorkspaceInvitationDTO> {
  assertWritableRepositoryContext(ctx, "workspace");

  return withTransaction(async (tx) => {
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

    const [revoked] = await tx
      .update(workspaceInvitation)
      .set({
        status: "revoked",
        revokedAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(workspaceInvitation.id, invitationId),
          eq(workspaceInvitation.workspaceId, ctx.auth.workspaceId),
          eq(workspaceInvitation.status, "pending")
        )
      )
      .returning();

    if (!revoked) {
      const [current] = await tx
        .select({
          id: workspaceInvitation.id,
          status: workspaceInvitation.status,
        })
        .from(workspaceInvitation)
        .where(
          and(
            eq(workspaceInvitation.id, invitationId),
            eq(workspaceInvitation.workspaceId, ctx.auth.workspaceId)
          )
        )
        .limit(1);

      if (!current) {
        throw new NotFoundError("Undangan tidak ditemukan.");
      }

      throw new ConflictError(
        "Hanya undangan yang masih tertunda yang dapat dibatalkan."
      );
    }

    const [inviter] = await tx
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, revoked.invitedByUserId))
      .limit(1);

    return toInvitationDTO(revoked, inviter?.name ?? ctx.auth.actor.name);
  }, ctx.db);
}

/**
 * Loads safe preview metadata for an invitation token (unauthenticated or
 * authenticated). Never exposes `tokenHash` or raw unmasked email.
 */
export async function getInvitationPreviewByToken(
  db: DatabaseClient,
  rawToken: string,
  currentActor: AuthenticatedActor | null
): Promise<InvitationPreviewDTO> {
  const tokenHash = hashInvitationToken(rawToken);
  const rows = await db
    .select({
      invitation: workspaceInvitation,
      workspaceName: workspace.name,
      workspaceSlug: workspace.slug,
      workspaceMode: workspace.mode,
      inviterName: user.name,
    })
    .from(workspaceInvitation)
    .innerJoin(workspace, eq(workspaceInvitation.workspaceId, workspace.id))
    .innerJoin(user, eq(workspaceInvitation.invitedByUserId, user.id))
    .where(eq(workspaceInvitation.tokenHash, tokenHash))
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new NotFoundError("Tautan undangan tidak valid atau tidak ditemukan.");
  }

  const { status, isExpired } = resolveEffectiveInvitationStatus(row.invitation);
  const emailMatchesCurrentUser = currentActor
    ? currentActor.email.trim().toLowerCase() === row.invitation.email
    : null;

  return {
    status,
    isExpired,
    canAccept: status === "pending" && emailMatchesCurrentUser === true,
    workspaceId: row.invitation.workspaceId,
    workspaceName: row.workspaceName,
    workspaceSlug: row.workspaceSlug,
    workspaceMode: row.workspaceMode,
    role: row.invitation.role,
    inviterName: row.inviterName,
    maskedEmail: maskEmailForPreview(row.invitation.email),
    emailMatchesCurrentUser,
    expiresAt: row.invitation.expiresAt.toISOString(),
  };
}

/**
 * Atomically redeems an email-bound, single-use invitation token inside a
 * PostgreSQL transaction so concurrent double-accept can never succeed twice.
 */
export async function acceptInvitationByToken(
  db: DatabaseClient,
  actor: AuthenticatedActor,
  rawToken: string
): Promise<AcceptedInvitationResultDTO> {
  const tokenHash = hashInvitationToken(rawToken);
  const actorEmail = actor.email.trim().toLowerCase();

  return withTransaction(async (tx) => {
    const rows = await tx
      .select({
        invitation: workspaceInvitation,
        workspaceName: workspace.name,
        workspaceSlug: workspace.slug,
        workspaceMode: workspace.mode,
      })
      .from(workspaceInvitation)
      .innerJoin(workspace, eq(workspaceInvitation.workspaceId, workspace.id))
      .where(eq(workspaceInvitation.tokenHash, tokenHash))
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new NotFoundError(
        "Tautan undangan tidak valid atau tidak ditemukan."
      );
    }

    if (actorEmail !== row.invitation.email) {
      throw new ForbiddenError(
        "Undangan ini ditujukan untuk alamat email yang berbeda. Masuk menggunakan akun email yang diundang."
      );
    }

    if (
      !isWorkspaceRoleCompatibleWithMode(
        row.invitation.role,
        row.workspaceMode
      )
    ) {
      throw new ForbiddenError(
        "Peran undangan tidak kompatibel dengan mode ruang kerja."
      );
    }

    // Atomic conditional single-use claim: requires status='pending' AND expires_at > now()
    const [claimed] = await tx
      .update(workspaceInvitation)
      .set({
        status: "accepted",
        acceptedAt: sql`now()`,
        acceptedByUserId: actor.userId,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(workspaceInvitation.id, row.invitation.id),
          eq(workspaceInvitation.status, "pending"),
          sql`${workspaceInvitation.expiresAt} > now()`
        )
      )
      .returning();

    if (!claimed) {
      const [latest] = await tx
        .select({
          status: workspaceInvitation.status,
          expiresAt: workspaceInvitation.expiresAt,
        })
        .from(workspaceInvitation)
        .where(eq(workspaceInvitation.id, row.invitation.id))
        .limit(1);

      if (latest?.status === "accepted") {
        throw new ConflictError("Undangan ini sudah digunakan sebelumnya.");
      }
      if (latest?.status === "revoked") {
        throw new ForbiddenError(
          "Undangan ini telah dibatalkan oleh admin ruang kerja."
        );
      }
      throw new ForbiddenError(
        "Undangan ini telah kedaluwarsa. Minta tautan baru dari admin ruang kerja."
      );
    }

    // Upsert workspace_member (activates a new member or reactivates inactive/revoked membership)
    const [existingMember] = await tx
      .select({
        id: workspaceMember.id,
        role: workspaceMember.role,
        status: workspaceMember.status,
      })
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, row.invitation.workspaceId),
          eq(workspaceMember.userId, actor.userId)
        )
      )
      .limit(1);

    let membershipId: string;
    let effectiveRole = row.invitation.role;

    if (existingMember) {
      // Never silently demote an already-active workspace admin
      if (
        existingMember.status === "active" &&
        canUpdateWorkspaceSettings(existingMember.role, row.workspaceMode)
      ) {
        effectiveRole = existingMember.role;
      }

      const [updatedMember] = await tx
        .update(workspaceMember)
        .set({
          role: effectiveRole,
          status: "active",
          invitedByUserId: row.invitation.invitedByUserId,
          updatedAt: sql`now()`,
        })
        .where(eq(workspaceMember.id, existingMember.id))
        .returning({ id: workspaceMember.id });

      membershipId = updatedMember?.id ?? existingMember.id;
    } else {
      membershipId = randomUUID();
      await tx.insert(workspaceMember).values({
        id: membershipId,
        workspaceId: row.invitation.workspaceId,
        userId: actor.userId,
        role: effectiveRole,
        status: "active",
        invitedByUserId: row.invitation.invitedByUserId,
      });
    }

    return {
      workspaceId: row.invitation.workspaceId,
      workspaceName: row.workspaceName,
      workspaceSlug: row.workspaceSlug,
      role: effectiveRole,
      membershipId,
    };
  }, db);
}
