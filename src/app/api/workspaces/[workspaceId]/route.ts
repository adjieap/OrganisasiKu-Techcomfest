import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  getAuthorizedWorkspace,
  updateAuthorizedWorkspaceSettings,
} from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const workspace = await getAuthorizedWorkspace(workspaceId);
    return Response.json({ workspace }, { status: 200 });
  } catch (error) {
    logServerError("api.workspaces.detail.get.error", error, {
      route: "/api/workspaces/[workspaceId]",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }

    const workspace = await updateAuthorizedWorkspaceSettings(workspaceId, body);
    return Response.json({ workspace }, { status: 200 });
  } catch (error) {
    logServerError("api.workspaces.detail.patch.error", error, {
      route: "/api/workspaces/[workspaceId]",
      method: "PATCH",
    });
    return toErrorResponse(error);
  }
}
