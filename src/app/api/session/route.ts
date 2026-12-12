import { getServerSession } from "@/lib/auth/session";
import { resolveAppRuntimeMode } from "@/lib/env/runtime-mode";
import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { listUserWorkspaces } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = resolveAppRuntimeMode();

  if (mode === "local_demo") {
    return Response.json(
      {
        mode: "local_demo",
        authenticated: false,
        user: null,
        expiresAt: null,
        workspaces: [],
      },
      { status: 200 }
    );
  }

  try {
    const session = await getServerSession();
    if (!session) {
      return Response.json(
        {
          mode: "production_auth",
          authenticated: false,
          user: null,
          expiresAt: null,
          workspaces: [],
        },
        { status: 200 }
      );
    }

    const workspaces = await listUserWorkspaces({
      requireSession: async () => session,
    });

    return Response.json(
      {
        mode: "production_auth",
        authenticated: true,
        user: session.actor,
        expiresAt: session.expiresAt.toISOString(),
        workspaces,
      },
      { status: 200 }
    );
  } catch (error) {
    logServerError("api.session.get.error", error, { route: "/api/session" });
    return toErrorResponse(error);
  }
}
