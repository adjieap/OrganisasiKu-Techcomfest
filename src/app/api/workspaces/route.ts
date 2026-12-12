import { toErrorResponse, ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  createUserWorkspace,
  listUserWorkspaces,
} from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const workspaces = await listUserWorkspaces();
    return Response.json({ workspaces }, { status: 200 });
  } catch (error) {
    logServerError("api.workspaces.list.error", error, {
      route: "/api/workspaces",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }

    const workspace = await createUserWorkspace(body);
    return Response.json({ workspace }, { status: 201 });
  } catch (error) {
    logServerError("api.workspaces.create.error", error, {
      route: "/api/workspaces",
      method: "POST",
    });
    return toErrorResponse(error);
  }
}
