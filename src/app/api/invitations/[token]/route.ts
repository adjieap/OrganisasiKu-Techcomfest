import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { previewWorkspaceInvitation } from "@/server/services/member.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ token: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { token } = await context.params;
    const invitation = await previewWorkspaceInvitation(token);
    return Response.json({ invitation }, { status: 200 });
  } catch (error) {
    logServerError("api.invitations.preview.error", error, {
      route: "/api/invitations/[token]",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}
