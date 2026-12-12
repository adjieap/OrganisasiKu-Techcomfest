import OnboardingView from "@/components/views/onboarding-view";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ create?: string }>;
}) {
  const resolved = await searchParams;
  await enforceProductionRouteAccess({
    pathname: "/onboarding",
    requireWorkspace: false,
    allowWhenHasWorkspaces: resolved.create === "1",
  });
  return <OnboardingView />;
}
