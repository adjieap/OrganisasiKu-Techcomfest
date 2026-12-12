import KegiatanDetailView from "@/components/views/kegiatan-detail-view";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";

export default async function KegiatanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await enforceProductionRouteAccess({
    pathname: `/kegiatan/${encodeURIComponent(id)}`,
  });
  return <KegiatanDetailView />;
}
