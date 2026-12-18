import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { getWorkspaceWorkloadOverview } from "@/server/services/task.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const url = new URL(request.url);
    const activityId = url.searchParams.get("activityId") ?? undefined;
    const divisionId = url.searchParams.get("divisionId") ?? undefined;

    const overview = await getWorkspaceWorkloadOverview(workspaceId, {
      activityId,
      divisionId,
    });
    return Response.json(overview, { status: 200 });
  } catch (error) {
    logServerError("api.workload.get.error", error, {
      route: "/api/workspaces/[workspaceId]/workload",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}
