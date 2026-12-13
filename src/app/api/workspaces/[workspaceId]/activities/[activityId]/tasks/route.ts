import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  createActivityTask,
  listActivityTasks,
} from "@/server/services/task.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string; activityId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId } = await context.params;
    const tasks = await listActivityTasks(workspaceId, activityId);
    return Response.json({ tasks }, { status: 200 });
  } catch (error) {
    logServerError("api.tasks.list.error", error, {
      route: "/api/workspaces/[workspaceId]/activities/[activityId]/tasks",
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

    const task = await createActivityTask(workspaceId, activityId, body);
    return Response.json({ task }, { status: 201 });
  } catch (error) {
    logServerError("api.tasks.create.error", error, {
      route: "/api/workspaces/[workspaceId]/activities/[activityId]/tasks",
      method: "POST",
    });
    return toErrorResponse(error);
  }
}
