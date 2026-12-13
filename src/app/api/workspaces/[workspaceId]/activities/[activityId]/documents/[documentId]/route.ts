import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  deleteActivityDocument,
  updateActivityDocument,
} from "@/server/services/document.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{
    workspaceId: string;
    activityId: string;
    documentId: string;
  }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId, documentId } = await context.params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }

    const document = await updateActivityDocument(
      workspaceId,
      activityId,
      documentId,
      body
    );
    return Response.json({ document }, { status: 200 });
  } catch (error) {
    logServerError("api.activity.documents.update.error", error, {
      route:
        "/api/workspaces/[workspaceId]/activities/[activityId]/documents/[documentId]",
      method: "PATCH",
    });
    return toErrorResponse(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId, documentId } = await context.params;
    const result = await deleteActivityDocument(
      workspaceId,
      activityId,
      documentId
    );
    return Response.json(result, { status: 200 });
  } catch (error) {
    logServerError("api.activity.documents.delete.error", error, {
      route:
        "/api/workspaces/[workspaceId]/activities/[activityId]/documents/[documentId]",
      method: "DELETE",
    });
    return toErrorResponse(error);
  }
}
