import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  getAuthorizedActivity,
  updateAuthorizedActivity,
} from "@/server/services/activity.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string; activityId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId } = await context.params;
    const activity = await getAuthorizedActivity(workspaceId, activityId);
    return Response.json({ activity }, { status: 200 });
  } catch (error) {
    logServerError("api.activities.detail.get.error", error, {
      route: "/api/workspaces/[workspaceId]/activities/[activityId]",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId } = await context.params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }

    const activity = await updateAuthorizedActivity(
      workspaceId,
      activityId,
      body
    );
    return Response.json({ activity }, { status: 200 });
  } catch (error) {
    logServerError("api.activities.detail.patch.error", error, {
      route: "/api/workspaces/[workspaceId]/activities/[activityId]",
      method: "PATCH",
    });
    return toErrorResponse(error);
  }
}
