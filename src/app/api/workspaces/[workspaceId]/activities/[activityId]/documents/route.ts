import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  createActivityDocument,
  listActivityDocuments,
} from "@/server/services/document.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string; activityId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId } = await context.params;
    const documents = await listActivityDocuments(workspaceId, activityId);
    return Response.json({ documents }, { status: 200 });
  } catch (error) {
    logServerError("api.activity.documents.list.error", error, {
      route: "/api/workspaces/[workspaceId]/activities/[activityId]/documents",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId } = await context.params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }

    const document = await createActivityDocument(workspaceId, activityId, body);
    return Response.json({ document }, { status: 201 });
  } catch (error) {
    logServerError("api.activity.documents.create.error", error, {
      route: "/api/workspaces/[workspaceId]/activities/[activityId]/documents",
      method: "POST",
    });
    return toErrorResponse(error);
  }
}
