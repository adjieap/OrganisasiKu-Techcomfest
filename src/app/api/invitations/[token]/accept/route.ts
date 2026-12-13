import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { acceptWorkspaceInvitation } from "@/server/services/member.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ token: string }>;
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { token } = await context.params;
    const result = await acceptWorkspaceInvitation(token);
    return Response.json({ result }, { status: 200 });
  } catch (error) {
    logServerError("api.invitations.accept.error", error, {
      route: "/api/invitations/[token]/accept",
      method: "POST",
    });
    return toErrorResponse(error);
  }
}
