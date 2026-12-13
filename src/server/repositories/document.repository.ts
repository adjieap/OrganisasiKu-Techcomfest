import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { withTransaction } from "@/lib/db";
import { activity } from "@/lib/db/activity-schema";
import { user } from "@/lib/db/auth-schema";
import {
  activityDocument,
  type ActivityDocumentRow,
} from "@/lib/db/document-schema";
import { workspaceMember } from "@/lib/db/workspace-schema";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/errors/app-error";
import type {
  CreateDocumentPayload,
  UpdateDocumentPayload,
} from "@/lib/validation/document";
import {
  assertVerifiedRepositoryContext,
  assertWritableRepositoryContext,
  type EventRepositoryContext,
  type WorkspaceMemberRepositoryContext,
  type WritableEventRepositoryContext,
} from "@/server/repositories/base";
import {
  isWorkspaceRole,
  type DocumentVisibility,
  type DomainRole,
} from "@/types/domain";
import type { ActivityDocumentDTO, DocumentListQuery } from "@/types/document";

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Authoritative server-side role-to-document visibility mapping (PRODUCT.md):
 * - Workspace admins (`admin_ketua_organisasi`, `ketua_panitia_independen`):
 *   all visibility tiers (`all_committee`, `internal_only`, `admin_only`).
 * - Active `anggota_internal` (and future `ketua_panitia`/`koordinator_divisi`):
 *   `all_committee` and `internal_only` (strictly blocked from `admin_only`).
 * - `panitia_eksternal`: strictly `all_committee` only.
 */
export function getReadableDocumentVisibilitiesForRole(
  role: DomainRole
): readonly DocumentVisibility[] {
  switch (role) {
    case "admin_ketua_organisasi":
    case "ketua_panitia_independen":
      return ["all_committee", "internal_only", "admin_only"];
    case "ketua_panitia":
    case "koordinator_divisi":
    case "anggota_internal":
      return ["all_committee", "internal_only"];
    case "panitia_eksternal":
      return ["all_committee"];
  }
}

function toDocumentDTO(
  row: ActivityDocumentRow,
  meta: {
    readonly activityTitle: string;
    readonly activityPeriod: string | null;
    readonly isActivityArchived: boolean;
    readonly creatorName: string;
  },
  canManageActivities: boolean
): ActivityDocumentDTO {
  const writable = canManageActivities && !meta.isActivityArchived;
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    activityId: row.activityId,
    activityTitle: meta.activityTitle,
    activityPeriod: meta.activityPeriod,
    isActivityArchived: meta.isActivityArchived,
    title: row.title,
    category: row.category,
    externalUrl: row.externalUrl,
    visibility: row.visibility,
    notes: row.notes,
    canEdit: writable,
    canDelete: writable,
    createdByUserId: row.createdByUserId,
    creatorName: meta.creatorName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertActiveAdminAndUnarchivedActivityInTx(
  tx: Parameters<Parameters<typeof withTransaction>[0]>[0],
  ctx: WritableEventRepositoryContext
): Promise<{
  readonly title: string;
  readonly period: string | null;
}> {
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
      title: activity.title,
      period: activity.period,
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
      "Kegiatan yang sudah diarsipkan bersifat hanya-baca — tautan dokumen tidak dapat diubah."
    );
  }

  return { title: actRow.title, period: actRow.period };
}

/**
 * Lists documents across the verified workspace strictly filtered by caller's
 * role-based visibility in SQL.
 */
export async function listWorkspaceDocumentsByAuthorizedContext(
  ctx: WorkspaceMemberRepositoryContext,
  canManageActivities: boolean,
  query: DocumentListQuery = {}
): Promise<ActivityDocumentDTO[]> {
  assertVerifiedRepositoryContext(ctx, "workspace_member");

  const allowedVisibilities = getReadableDocumentVisibilitiesForRole(
    ctx.auth.role
  );

  const conditions = [
    eq(activityDocument.workspaceId, ctx.auth.workspaceId),
    inArray(activityDocument.visibility, [...allowedVisibilities]),
  ];

  if (query.category) {
    conditions.push(eq(activityDocument.category, query.category));
  }
  if (query.activityId) {
    conditions.push(eq(activityDocument.activityId, query.activityId));
  }
  if (query.q) {
    const pattern = `%${escapeIlikePattern(query.q)}%`;
    const searchPred = or(
      ilike(activityDocument.title, pattern),
      ilike(activityDocument.notes, pattern),
      ilike(activity.title, pattern)
    );
    if (searchPred) {
      conditions.push(searchPred);
    }
  }

  const rows = await ctx.db
    .select({
      doc: activityDocument,
      activityTitle: activity.title,
      activityPeriod: activity.period,
      activityStatus: activity.status,
      activityArchivedAt: activity.archivedAt,
      creatorName: user.name,
    })
    .from(activityDocument)
    .innerJoin(activity, eq(activityDocument.activityId, activity.id))
    .innerJoin(user, eq(activityDocument.createdByUserId, user.id))
    .where(and(...conditions))
    .orderBy(desc(activityDocument.updatedAt), desc(activityDocument.createdAt));

  return rows.map((row) =>
    toDocumentDTO(
      row.doc,
      {
        activityTitle: row.activityTitle,
        activityPeriod: row.activityPeriod,
        isActivityArchived:
          row.activityArchivedAt !== null || row.activityStatus === "archived",
        creatorName: row.creatorName,
      },
      canManageActivities
    )
  );
}

/**
 * Lists documents for a single verified activity filtered by caller's
 * role-based visibility in SQL.
 */
export async function listActivityDocumentsByAuthorizedContext(
  ctx: EventRepositoryContext,
  canManageActivities: boolean
): Promise<ActivityDocumentDTO[]> {
  assertVerifiedRepositoryContext(ctx, "event");

  const allowedVisibilities = getReadableDocumentVisibilitiesForRole(
    ctx.auth.role
  );

  const rows = await ctx.db
    .select({
      doc: activityDocument,
      activityTitle: activity.title,
      activityPeriod: activity.period,
      creatorName: user.name,
    })
    .from(activityDocument)
    .innerJoin(activity, eq(activityDocument.activityId, activity.id))
    .innerJoin(user, eq(activityDocument.createdByUserId, user.id))
    .where(
      and(
        eq(activityDocument.workspaceId, ctx.auth.workspaceId),
        eq(activityDocument.activityId, ctx.auth.eventId),
        inArray(activityDocument.visibility, [...allowedVisibilities])
      )
    )
    .orderBy(desc(activityDocument.updatedAt), desc(activityDocument.createdAt));

  return rows.map((row) =>
    toDocumentDTO(
      row.doc,
      {
        activityTitle: row.activityTitle,
        activityPeriod: row.activityPeriod,
        isActivityArchived: ctx.auth.isArchived,
        creatorName: row.creatorName,
      },
      canManageActivities
    )
  );
}

/**
 * Creates a Cloud Document metadata & external-link entry inside an
 * interactive transaction with TOCTOU admin and archive-lock checks.
 */
export async function createDocumentByAuthorizedContext(
  ctx: WritableEventRepositoryContext,
  input: CreateDocumentPayload
): Promise<ActivityDocumentDTO> {
  assertWritableRepositoryContext(ctx, "event");

  const docId = randomUUID();

  return withTransaction(async (tx) => {
    const actMeta = await assertActiveAdminAndUnarchivedActivityInTx(tx, ctx);

    const [inserted] = await tx
      .insert(activityDocument)
      .values({
        id: docId,
        workspaceId: ctx.auth.workspaceId,
        activityId: ctx.auth.eventId,
        title: input.title,
        category: input.category,
        externalUrl: input.externalUrl,
        visibility: input.visibility,
        notes: input.notes,
        createdByUserId: ctx.auth.actor.userId,
      })
      .returning();

    if (!inserted) {
      throw new Error("Document insert returned no record.");
    }

    return toDocumentDTO(
      inserted,
      {
        activityTitle: actMeta.title,
        activityPeriod: actMeta.period,
        isActivityArchived: false,
        creatorName: ctx.auth.actor.name,
      },
      true
    );
  }, ctx.db);
}

/**
 * Updates a Cloud Document link/metadata record inside an interactive
 * transaction with archive lock and PostgreSQL `now()` timestamp.
 */
export async function updateDocumentByAuthorizedContext(
  ctx: WritableEventRepositoryContext,
  documentId: string,
  input: UpdateDocumentPayload
): Promise<ActivityDocumentDTO> {
  assertWritableRepositoryContext(ctx, "event");

  return withTransaction(async (tx) => {
    const actMeta = await assertActiveAdminAndUnarchivedActivityInTx(tx, ctx);

    const [existing] = await tx
      .select({
        doc: activityDocument,
        creatorName: user.name,
      })
      .from(activityDocument)
      .innerJoin(user, eq(activityDocument.createdByUserId, user.id))
      .where(
        and(
          eq(activityDocument.id, documentId),
          eq(activityDocument.activityId, ctx.auth.eventId),
          eq(activityDocument.workspaceId, ctx.auth.workspaceId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Tautan dokumen tidak ditemukan pada kegiatan ini.");
    }

    const [updated] = await tx
      .update(activityDocument)
      .set({
        title: input.title ?? existing.doc.title,
        category: input.category ?? existing.doc.category,
        externalUrl: input.externalUrl ?? existing.doc.externalUrl,
        visibility: input.visibility ?? existing.doc.visibility,
        notes: input.notes ?? existing.doc.notes,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(activityDocument.id, existing.doc.id),
          eq(activityDocument.activityId, ctx.auth.eventId),
          eq(activityDocument.workspaceId, ctx.auth.workspaceId)
        )
      )
      .returning();

    if (!updated) {
      throw new NotFoundError("Tautan dokumen tidak ditemukan pada kegiatan ini.");
    }

    return toDocumentDTO(
      updated,
      {
        activityTitle: actMeta.title,
        activityPeriod: actMeta.period,
        isActivityArchived: false,
        creatorName: existing.creatorName,
      },
      true
    );
  }, ctx.db);
}

/**
 * Removes a Cloud Document external-link entry on a non-archived activity.
 * External files on Google Drive/Docs are never touched.
 */
export async function deleteDocumentByAuthorizedContext(
  ctx: WritableEventRepositoryContext,
  documentId: string
): Promise<{ readonly deletedId: string }> {
  assertWritableRepositoryContext(ctx, "event");

  return withTransaction(async (tx) => {
    await assertActiveAdminAndUnarchivedActivityInTx(tx, ctx);

    const [deleted] = await tx
      .delete(activityDocument)
      .where(
        and(
          eq(activityDocument.id, documentId),
          eq(activityDocument.activityId, ctx.auth.eventId),
          eq(activityDocument.workspaceId, ctx.auth.workspaceId)
        )
      )
      .returning({ id: activityDocument.id });

    if (!deleted) {
      throw new NotFoundError("Tautan dokumen tidak ditemukan pada kegiatan ini.");
    }

    return { deletedId: deleted.id };
  }, ctx.db);
}
