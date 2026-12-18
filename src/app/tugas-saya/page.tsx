import MyTasksView from "@/components/views/my-tasks-view";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";

export default async function TugasSayaPage() {
  await enforceProductionRouteAccess({ pathname: "/tugas-saya" });
  return <MyTasksView />;
}
