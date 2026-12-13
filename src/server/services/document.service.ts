import "server-only";
import { ValidationError } from "@/lib/errors/app-error";
import {
  createDocumentSchema,
  documentListQuerySchema,
  updateDocumentSchema,
} from "@/lib/validation/document";
import {
  authorizeActivityListRead,
  authorizeActivityRead,
  authorizeActivityWrite,
  type ActivityAuthorizerDeps,
} from "@/server/policies/activity-auth";
import {
  createDocumentByAuthorizedContext,
  deleteDocumentByAuthorizedContext,
  listActivityDocumentsByAuthorizedContext,
  listWorkspaceDocumentsByAuthorizedContext,
  updateDocumentByAuthorizedContext,
} from "@/server/repositories/document.repository";
import type { ActivityDocumentDTO } from "@/types/document";

export type DocumentServiceDeps = ActivityAuthorizerDeps;

export async function listWorkspaceDocuments(
  workspaceId: string,
  rawQuery: Record<string, string | undefined> = {},
  deps: DocumentServiceDeps = {}
): Promise<ActivityDocumentDTO[]> {
  const { db, auth, canManageActivities } = await authorizeActivityListRead(
    workspaceId,
    deps
  );

  const parsed = documentListQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Parameter filter dokumen tidak valid."
    );
  }

  return listWorkspaceDocumentsByAuthorizedContext(
    { db, auth },
    canManageActivities,
    parsed.data
  );
}

export async function listActivityDocuments(
  workspaceId: string,
  activityId: string,
  deps: DocumentServiceDeps = {}
): Promise<ActivityDocumentDTO[]> {
  const { db, auth, canManageActivities } = await authorizeActivityRead(
    workspaceId,
    activityId,
    deps
  );
  return listActivityDocumentsByAuthorizedContext(
    { db, auth },
    canManageActivities
  );
}

export async function createActivityDocument(
  workspaceId: string,
  activityId: string,
  rawInput: unknown,
  deps: DocumentServiceDeps = {}
): Promise<ActivityDocumentDTO> {
  const ctx = await authorizeActivityWrite(workspaceId, activityId, deps);

  const parsed = createDocumentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Data tautan dokumen tidak valid."
    );
  }

  return createDocumentByAuthorizedContext(ctx, parsed.data);
}

export async function updateActivityDocument(
  workspaceId: string,
  activityId: string,
  documentId: string,
  rawInput: unknown,
  deps: DocumentServiceDeps = {}
): Promise<ActivityDocumentDTO> {
  const ctx = await authorizeActivityWrite(workspaceId, activityId, deps);

  const normalizedDocId = documentId.trim();
  if (!normalizedDocId) {
    throw new ValidationError("ID dokumen tidak valid.");
  }

  const parsed = updateDocumentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ??
        "Data pembaruan tautan dokumen tidak valid."
    );
  }

  return updateDocumentByAuthorizedContext(ctx, normalizedDocId, parsed.data);
}

export async function deleteActivityDocument(
  workspaceId: string,
  activityId: string,
  documentId: string,
  deps: DocumentServiceDeps = {}
): Promise<{ readonly deletedId: string }> {
  const ctx = await authorizeActivityWrite(workspaceId, activityId, deps);

  const normalizedDocId = documentId.trim();
  if (!normalizedDocId) {
    throw new ValidationError("ID dokumen tidak valid.");
  }

  return deleteDocumentByAuthorizedContext(ctx, normalizedDocId);
}
