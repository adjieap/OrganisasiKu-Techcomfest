import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { listWorkspaceDocuments } from "@/server/services/document.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const url = new URL(request.url);
    const rawQuery: Record<string, string | undefined> = {};
    for (const [key, value] of url.searchParams.entries()) {
      rawQuery[key] = value;
    }

    const documents = await listWorkspaceDocuments(workspaceId, rawQuery);
    return Response.json({ documents }, { status: 200 });
  } catch (error) {
    logServerError("api.workspace.documents.list.error", error, {
      route: "/api/workspaces/[workspaceId]/documents",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}
