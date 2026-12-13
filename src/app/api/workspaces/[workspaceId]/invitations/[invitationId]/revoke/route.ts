import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { revokeWorkspaceInvitation } from "@/server/services/member.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string; invitationId: string }>;
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, invitationId } = await context.params;
    const invitation = await revokeWorkspaceInvitation(
      workspaceId,
      invitationId
    );
    return Response.json({ invitation }, { status: 200 });
  } catch (error) {
    logServerError("api.invitations.revoke.error", error, {
      route: "/api/workspaces/[workspaceId]/invitations/[invitationId]/revoke",
      method: "POST",
    });
    return toErrorResponse(error);
  }
}
