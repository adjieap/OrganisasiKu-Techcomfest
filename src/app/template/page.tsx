import TemplateView from "@/components/views/template-view";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";

export default async function TemplatePage() {
  await enforceProductionRouteAccess({ pathname: "/template" });
  return <TemplateView />;
}
