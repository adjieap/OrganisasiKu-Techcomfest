import DokumenView from "@/components/views/dokumen-view";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";

export default async function DokumenPage() {
  await enforceProductionRouteAccess({ pathname: "/dokumen" });
  return <DokumenView />;
}
