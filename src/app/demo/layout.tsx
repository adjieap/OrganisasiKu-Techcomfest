import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  DemoProvider,
  type InitialServerBootstrap,
} from "@/components/demo-provider";

export const metadata: Metadata = {
  title: "Mode Demo — OrganisasiKu",
  description:
    "Jelajahi seluruh fitur OrganisasiKu secara langsung tanpa login menggunakan data simulasi organisasi dan kepanitiaan di browser Anda.",
};

const PUBLIC_DEMO_BOOTSTRAP: InitialServerBootstrap = {
  runtimeMode: "local_demo",
  authenticated: false,
  user: null,
  expiresAt: null,
  workspaces: [],
  configError: null,
};

/**
 * Isolated public no-login Demo Sandbox layout.
 *
 * Security boundary:
 * - Overrides DemoProvider strictly within `/demo/*` to `local_demo` mode with
 *   automatic browser-local demo sign-in (`autoSignInDemo`).
 * - Never touches Neon PostgreSQL, Better Auth sessions, or `/api/workspaces/*`.
 * - Never relaxes `enforceProductionRouteAccess()` on protected production routes.
 */
export default function PublicDemoLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <DemoProvider
      initialBootstrap={PUBLIC_DEMO_BOOTSTRAP}
      routeBase="/demo"
      autoSignInDemo
    >
      {children}
    </DemoProvider>
  );
}
