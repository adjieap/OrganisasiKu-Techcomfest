import PengaturanView from "@/components/views/pengaturan-view";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";

export default async function PengaturanPage() {
  await enforceProductionRouteAccess({ pathname: "/pengaturan" });
  return <PengaturanView />;
}
