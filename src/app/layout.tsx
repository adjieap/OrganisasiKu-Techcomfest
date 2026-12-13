import type { Metadata } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import type { ReactNode } from "react";
import { DemoProvider, type InitialServerBootstrap } from "@/components/demo-provider";
import { getServerSession } from "@/lib/auth/session";
import { resolveAppRuntimeMode } from "@/lib/env/runtime-mode";
import { logServerError } from "@/lib/logging/logger";
import { listUserWorkspaces } from "@/server/services/workspace.service";
import "./globals.css";

const bricolageDisplay = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "OrganisasiKu — Ruang Kerja Operasional Organisasi Mahasiswa",
  description:
    "Platform manajemen program kerja, kepanitiaan, divisi kustom, tugas, dan tautan dokumen untuk organisasi mahasiswa.",
};

async function loadInitialBootstrap(): Promise<InitialServerBootstrap> {
  const runtimeMode = resolveAppRuntimeMode();

  if (runtimeMode === "local_demo") {
    return {
      runtimeMode: "local_demo",
      authenticated: false,
      user: null,
      expiresAt: null,
      workspaces: [],
      configError: null,
    };
  }

  try {
    const session = await getServerSession();
    if (!session) {
      return {
        runtimeMode: "production_auth",
        authenticated: false,
        user: null,
        expiresAt: null,
        workspaces: [],
        configError: null,
      };
    }

    const workspaces = await listUserWorkspaces({
      requireSession: async () => session,
    });

    return {
      runtimeMode: "production_auth",
      authenticated: true,
      user: session.actor,
      expiresAt: session.expiresAt.toISOString(),
      workspaces,
      configError: null,
    };
  } catch (error) {
    logServerError("layout.bootstrap.error", error);
    return {
      runtimeMode: "production_auth",
      authenticated: false,
      user: null,
      expiresAt: null,
      workspaces: [],
      configError:
        "Konfigurasi autentikasi atau basis data server belum siap. Mode demo lokal tidak diaktifkan secara otomatis.",
    };
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const initialBootstrap = await loadInitialBootstrap();

  return (
    <html lang="id" className={bricolageDisplay.variable}>
      <body>
        <DemoProvider initialBootstrap={initialBootstrap}>
          {children}
        </DemoProvider>
      </body>
    </html>
  );
}
