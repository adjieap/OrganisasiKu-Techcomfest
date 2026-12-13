import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  deleteActivityDivision,
  updateActivityDivision,
} from "@/server/services/task.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{
    workspaceId: string;
    activityId: string;
    divisionId: string;
  }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId, divisionId } = await context.params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }

    const division = await updateActivityDivision(
      workspaceId,
      activityId,
      divisionId,
      body
    );
    return Response.json({ division }, { status: 200 });
  } catch (error) {
    logServerError("api.divisions.update.error", error, {
      route:
        "/api/workspaces/[workspaceId]/activities/[activityId]/divisions/[divisionId]",
      method: "PATCH",
    });
    return toErrorResponse(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId, divisionId } = await context.params;
    const result = await deleteActivityDivision(
      workspaceId,
      activityId,
      divisionId
    );
    return Response.json(result, { status: 200 });
  } catch (error) {
    logServerError("api.divisions.delete.error", error, {
      route:
        "/api/workspaces/[workspaceId]/activities/[activityId]/divisions/[divisionId]",
      method: "DELETE",
    });
    return toErrorResponse(error);
  }
}
