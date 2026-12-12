import DashboardView from "@/components/views/dashboard-view";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";

export default async function DashboardPage() {
  await enforceProductionRouteAccess({ pathname: "/" });
  return <DashboardView />;
}
