import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  createActivityDivision,
  listActivityDivisions,
} from "@/server/services/task.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ workspaceId: string; activityId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId } = await context.params;
    const divisions = await listActivityDivisions(workspaceId, activityId);
    return Response.json({ divisions }, { status: 200 });
  } catch (error) {
    logServerError("api.divisions.list.error", error, {
      route: "/api/workspaces/[workspaceId]/activities/[activityId]/divisions",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { workspaceId, activityId } = await context.params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }

    const division = await createActivityDivision(
      workspaceId,
      activityId,
      body
    );
    return Response.json({ division }, { status: 201 });
  } catch (error) {
    logServerError("api.divisions.create.error", error, {
      route: "/api/workspaces/[workspaceId]/activities/[activityId]/divisions",
      method: "POST",
    });
    return toErrorResponse(error);
  }
}
