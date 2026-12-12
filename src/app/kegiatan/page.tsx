import KegiatanView from "@/components/views/kegiatan-view";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";

export default async function KegiatanPage() {
  await enforceProductionRouteAccess({ pathname: "/kegiatan" });
  return <KegiatanView />;
}
