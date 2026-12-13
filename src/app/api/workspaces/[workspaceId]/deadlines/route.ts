import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { getWorkspaceDeadlinesOverview } from "@/server/services/task.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit") ?? "8");
    const limit = Number.isFinite(rawLimit) ? rawLimit : 8;

    const overview = await getWorkspaceDeadlinesOverview(workspaceId, limit);
    return Response.json(overview, { status: 200 });
  } catch (error) {
    logServerError("api.deadlines.list.error", error, {
      route: "/api/workspaces/[workspaceId]/deadlines",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}
