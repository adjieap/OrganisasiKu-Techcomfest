import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Public Landing Page Integrity & Product Truth", () => {
  it("provides both root / and /landing routes backed by LandingView", () => {
    const homeSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/page.tsx"),
      "utf8"
    );
    const landingPageSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/landing/page.tsx"),
      "utf8"
    );

    expect(homeSource).toContain("LandingView");
    expect(homeSource).toContain("DashboardView");
    expect(homeSource).toContain("getServerSession");
    expect(landingPageSource).toContain("LandingView");
  });

  it("honors PRODUCT.md truth boundaries (primary /demo CTA, role scenarios, no fake claims)", () => {
    const viewSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/views/landing-view.tsx"),
      "utf8"
    );

    expect(viewSource).toContain('href="/demo"');
    expect(viewSource).toContain('href="/register"');
    expect(viewSource).toContain('href="/login"');
    expect(viewSource).toContain("Event Health");
    expect(viewSource).toContain("Cloud Document");
    expect(viewSource).toContain("Admin / Ketua Organisasi");
    expect(viewSource).toContain("Ketua Panitia Independen");

    // Approved 3-tier preview section (#paket) must stay transparently labeled as pilot-free
    expect(viewSource).toContain('id="paket"');
    expect(viewSource).toContain("Pratinjau skema paket");

    // Must not fabricate discounts, fake checkout flows, or excluded MVP AI claims
    expect(viewSource).not.toMatch(/30%\s*OFF/i);
    expect(viewSource).not.toMatch(/Smart AI-Assistant/i);
    expect(viewSource).not.toMatch(/checkout|midtrans|stripe/i);
  });

  it("ships static feature demo video, poster asset, and reduced-motion-safe scroll reveal", () => {
    expect(
      fs.existsSync(
        path.resolve(process.cwd(), "public/demo/organisasiku-feature-demo.mp4")
      )
    ).toBe(true);
    expect(
      fs.existsSync(
        path.resolve(process.cwd(), "public/demo/organisasiku-demo-poster.png")
      )
    ).toBe(true);

    const viewSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/views/landing-view.tsx"),
      "utf8"
    );
    const cssSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/views/landing.css"),
      "utf8"
    );

    expect(viewSource).toContain("/demo/organisasiku-feature-demo.mp4");
    expect(viewSource).toContain("/demo/organisasiku-demo-poster.png");
    expect(cssSource).toContain("prefers-reduced-motion: reduce");
  });
});
