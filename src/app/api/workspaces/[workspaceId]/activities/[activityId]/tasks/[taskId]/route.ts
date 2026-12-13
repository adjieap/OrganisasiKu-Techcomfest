import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { updateActivityTask } from "@/server/services/task.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{
    workspaceId: string;
    activityId: string;
    taskId: string;
  }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId, taskId } = await context.params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }

    const task = await updateActivityTask(
      workspaceId,
      activityId,
      taskId,
      body
    );
    return Response.json({ task }, { status: 200 });
  } catch (error) {
    logServerError("api.tasks.update.error", error, {
      route:
        "/api/workspaces/[workspaceId]/activities/[activityId]/tasks/[taskId]",
      method: "PATCH",
    });
    return toErrorResponse(error);
  }
}
