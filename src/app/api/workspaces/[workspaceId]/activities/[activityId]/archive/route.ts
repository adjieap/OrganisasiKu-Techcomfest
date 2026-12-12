import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { archiveAuthorizedActivity } from "@/server/services/activity.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string; activityId: string }>;
}

/**
 * Dedicated irreversible archive endpoint.
 * Production activities are archive-only (no restore/unarchive or hard-delete endpoint).
 */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId } = await context.params;
    const activity = await archiveAuthorizedActivity(workspaceId, activityId);
    return Response.json({ activity }, { status: 200 });
  } catch (error) {
    logServerError("api.activities.archive.post.error", error, {
      route: "/api/workspaces/[workspaceId]/activities/[activityId]/archive",
      method: "POST",
    });
    return toErrorResponse(error);
  }
}
