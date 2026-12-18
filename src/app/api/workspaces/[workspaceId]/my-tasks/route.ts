import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { getMyWorkspaceTasksOverview } from "@/server/services/task.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const url = new URL(request.url);
    const activityId = url.searchParams.get("activityId") ?? undefined;

    const overview = await getMyWorkspaceTasksOverview(workspaceId, {
      activityId,
    });
    return Response.json(overview, { status: 200 });
  } catch (error) {
    logServerError("api.my_tasks.get.error", error, {
      route: "/api/workspaces/[workspaceId]/my-tasks",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}
