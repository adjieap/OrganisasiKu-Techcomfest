import { redirect } from "next/navigation";
import DashboardView from "@/components/views/dashboard-view";
import LandingView from "@/components/views/landing-view";
import { getServerSession } from "@/lib/auth/session";
import { resolveAppRuntimeMode } from "@/lib/env/runtime-mode";
import { logServerError } from "@/lib/logging/logger";
import { listUserWorkspaces } from "@/server/services/workspace.service";

export default async function HomePage() {
  const mode = resolveAppRuntimeMode();
  if (mode === "local_demo") {
    return <DashboardView />;
  }

  let session;
  try {
    session = await getServerSession();
  } catch (error) {
    logServerError("home_page.session.error", error, { pathname: "/" });
    // Fail closed via AppShell's server-configuration error state (never fall back to demo).
    return <DashboardView />;
  }

  if (!session) {
    return <LandingView isAuthenticated={false} />;
  }

  let workspaces;
  try {
    workspaces = await listUserWorkspaces({
      requireSession: async () => session,
    });
  } catch (error) {
    logServerError("home_page.workspaces.error", error, { pathname: "/" });
    return <DashboardView />;
  }

  if (workspaces.length === 0) {
    redirect("/onboarding");
  }

  return <DashboardView />;
}
