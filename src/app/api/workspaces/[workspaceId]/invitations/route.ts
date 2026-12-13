import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  createWorkspaceInvitation,
  listWorkspaceInvitations,
} from "@/server/services/member.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const invitations = await listWorkspaceInvitations(workspaceId);
    return Response.json({ invitations }, { status: 200 });
  } catch (error) {
    logServerError("api.invitations.list.error", error, {
      route: "/api/workspaces/[workspaceId]/invitations",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }

    const result = await createWorkspaceInvitation(workspaceId, body);
    return Response.json(result, { status: 201 });
  } catch (error) {
    logServerError("api.invitations.create.error", error, {
      route: "/api/workspaces/[workspaceId]/invitations",
      method: "POST",
    });
    return toErrorResponse(error);
  }
}
