import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { listWorkspaceMembers } from "@/server/services/member.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const members = await listWorkspaceMembers(workspaceId);
    return Response.json({ members }, { status: 200 });
  } catch (error) {
    logServerError("api.members.list.error", error, {
      route: "/api/workspaces/[workspaceId]/members",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}
