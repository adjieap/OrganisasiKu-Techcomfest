import AnggotaView from "@/components/views/anggota-view";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";

export default async function AnggotaPage() {
  await enforceProductionRouteAccess({ pathname: "/anggota" });
  return <AnggotaView />;
}
