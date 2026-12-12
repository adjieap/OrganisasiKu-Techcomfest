import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  createWorkspaceActivity,
  listWorkspaceActivities,
} from "@/server/services/activity.service";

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

    const activities = await listWorkspaceActivities(workspaceId, rawQuery);
    return Response.json({ activities }, { status: 200 });
  } catch (error) {
    logServerError("api.activities.list.error", error, {
      route: "/api/workspaces/[workspaceId]/activities",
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

    const activity = await createWorkspaceActivity(workspaceId, body);
    return Response.json({ activity }, { status: 201 });
  } catch (error) {
    logServerError("api.activities.create.error", error, {
      route: "/api/workspaces/[workspaceId]/activities",
      method: "POST",
    });
    return toErrorResponse(error);
  }
}
