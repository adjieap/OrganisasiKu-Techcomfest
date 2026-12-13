import type { Metadata } from "next";
import LandingView from "@/components/views/landing-view";
import { getServerSession } from "@/lib/auth/session";
import { resolveAppRuntimeMode } from "@/lib/env/runtime-mode";

export const metadata: Metadata = {
  title: "OrganisasiKu — Kelola Program Kerja & Kepanitiaan Lebih Rapi",
  description:
    "Platform manajemen program kerja, divisi kustom, Event Health, dan Cloud Document untuk organisasi mahasiswa dan kepanitiaan independen.",
};

export default async function LandingPreviewPage() {
  let isAuthenticated = false;
  if (resolveAppRuntimeMode() === "production_auth") {
    try {
      const session = await getServerSession();
      isAuthenticated = Boolean(session);
    } catch {
      isAuthenticated = false;
    }
  }

  return <LandingView isAuthenticated={isAuthenticated} />;
}
