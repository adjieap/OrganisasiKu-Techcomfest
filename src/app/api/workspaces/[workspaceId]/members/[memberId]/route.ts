import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { updateWorkspaceMember } from "@/server/services/member.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string; memberId: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { workspaceId, memberId } = await context.params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }

    const member = await updateWorkspaceMember(workspaceId, memberId, body);
    return Response.json({ member }, { status: 200 });
  } catch (error) {
    logServerError("api.members.update.error", error, {
      route: "/api/workspaces/[workspaceId]/members/[memberId]",
      method: "PATCH",
    });
    return toErrorResponse(error);
  }
}
