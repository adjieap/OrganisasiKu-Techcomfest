import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACTIVE_DEMO_WORKSPACE_HINT_KEY,
  ACTIVE_WORKSPACE_HINT_KEY,
  resolveDemoRouteHref,
} from "@/components/demo-provider";
import { enforceProductionRouteAccess } from "@/lib/auth/server-guard";
import { resolveAppRuntimeMode } from "@/lib/env/runtime-mode";

const PUBLIC_DEMO_FILES = [
  "src/app/demo/layout.tsx",
  "src/app/demo/page.tsx",
  "src/app/demo/beban-kerja/page.tsx",
  "src/app/demo/tugas-saya/page.tsx",
  "src/app/demo/kegiatan/page.tsx",
  "src/app/demo/kegiatan/[id]/page.tsx",
  "src/app/demo/anggota/page.tsx",
  "src/app/demo/dokumen/page.tsx",
  "src/app/demo/template/page.tsx",
  "src/app/demo/pengaturan/page.tsx",
  "src/app/demo/onboarding/page.tsx",
] as const;

describe("Public No-Login Demo Mode (/demo/*)", () => {
  it("resolves internal routes cleanly for both root and /demo namespaces", () => {
    expect(resolveDemoRouteHref("", "/")).toBe("/");
    expect(resolveDemoRouteHref("", "/kegiatan")).toBe("/kegiatan");
    expect(resolveDemoRouteHref("", "/kegiatan/act-1")).toBe("/kegiatan/act-1");

    expect(resolveDemoRouteHref("/demo", "/")).toBe("/demo");
    expect(resolveDemoRouteHref("/demo", "/?tab=1")).toBe("/demo?tab=1");
    expect(resolveDemoRouteHref("/demo", "/kegiatan")).toBe("/demo/kegiatan");
    expect(resolveDemoRouteHref("/demo", "/kegiatan/act-1")).toBe(
      "/demo/kegiatan/act-1"
    );
    expect(resolveDemoRouteHref("/demo", "/kegiatan?status=archived")).toBe(
      "/demo/kegiatan?status=archived"
    );
    expect(resolveDemoRouteHref("/demo", "/dokumen")).toBe("/demo/dokumen");
    expect(resolveDemoRouteHref("/demo", "/beban-kerja")).toBe(
      "/demo/beban-kerja"
    );
    expect(resolveDemoRouteHref("/demo", "/tugas-saya")).toBe(
      "/demo/tugas-saya"
    );
    expect(resolveDemoRouteHref("/demo", "/template")).toBe("/demo/template");
    expect(resolveDemoRouteHref("/demo", "/anggota")).toBe("/demo/anggota");
    expect(resolveDemoRouteHref("/demo", "/pengaturan")).toBe(
      "/demo/pengaturan"
    );
    expect(resolveDemoRouteHref("/demo", "/onboarding?create=1")).toBe(
      "/demo/onboarding?create=1"
    );

    // Idempotent for already-prefixed paths and safe for external links
    expect(resolveDemoRouteHref("/demo", "/demo")).toBe("/demo");
    expect(resolveDemoRouteHref("/demo", "/demo/kegiatan")).toBe(
      "/demo/kegiatan"
    );
    expect(
      resolveDemoRouteHref("/demo", "https://drive.google.com/file/d/123")
    ).toBe("https://drive.google.com/file/d/123");
  });

  it("isolates public demo workspace selection hint from production workspace hint", () => {
    expect(ACTIVE_DEMO_WORKSPACE_HINT_KEY).not.toBe(ACTIVE_WORKSPACE_HINT_KEY);
  });

  it("keeps all /demo/* routes completely decoupled from server auth guards and database services", () => {
    for (const relPath of PUBLIC_DEMO_FILES) {
      const fullPath = path.resolve(process.cwd(), relPath);
      expect(fs.existsSync(fullPath)).toBe(true);
      const source = fs.readFileSync(fullPath, "utf8");
      expect(source).not.toContain("@/lib/auth/server-guard");
      expect(source).not.toContain("@/server/");
      expect(source).not.toContain("@/lib/db");
    }

    const layoutSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/demo/layout.tsx"),
      "utf8"
    );
    expect(layoutSource).toContain('runtimeMode: "local_demo"');
    expect(layoutSource).toContain('routeBase="/demo"');
    expect(layoutSource).toContain("autoSignInDemo");

    const appShellSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/app-shell.tsx"),
      "utf8"
    );
    const onboardingSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/views/onboarding-view.tsx"),
      "utf8"
    );
    expect(appShellSource).toMatch(/if\s*\(isPublicDemo\)\s*\{[\s\S]*?router\.push\("\/landing"\)/);
    expect(onboardingSource).toMatch(/if\s*\(isPublicDemo\)\s*\{[\s\S]*?router\.push\("\/landing"\)/);
  });

  it("preserves fail-closed production authentication boundaries on protected routes", async () => {
    expect(
      resolveAppRuntimeMode({
        NODE_ENV: "production",
        ORGANISASIKU_APP_MODE: "demo",
      })
    ).toBe("production_auth");

    let redirectedTo: string | null = null;
    await expect(
      enforceProductionRouteAccess(
        { pathname: "/" },
        {
          resolveMode: () => "production_auth",
          getSession: async () => null,
          redirectFn: (destination) => {
            redirectedTo = destination;
            throw new Error(`REDIRECT:${destination}`);
          },
        }
      )
    ).rejects.toThrow("REDIRECT:/login");
    expect(redirectedTo).toBe("/login");
  });
});
