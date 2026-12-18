import WorkloadView from "@/components/views/workload-view";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";

export default async function BebanKerjaPage() {
  await enforceProductionRouteAccess({ pathname: "/beban-kerja" });
  return <WorkloadView />;
}
