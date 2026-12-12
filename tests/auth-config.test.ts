import { describe, expect, it } from "vitest";
import { toNextJsHandler } from "better-auth/next-js";
import { createAuth } from "@/lib/auth/config";
import { createDb } from "@/lib/db";

describe("Better Auth + Drizzle + Next.js boundary", () => {
  const db = createDb("postgresql://user:pass@localhost:5432/organisasiku?sslmode=require");

  it("creates Better Auth instance with Next.js route handler and cookie security", async () => {
    const prodAuth = createAuth({
      db,
      env: {
        BETTER_AUTH_SECRET: "a-very-secure-secret-key-with-at-least-32-characters",
        BETTER_AUTH_URL: "https://organisasiku.example.invalid",
        NODE_ENV: "production",
      },
    });

    expect(prodAuth.options.advanced?.useSecureCookies).toBe(true);
    expect(prodAuth.options.advanced?.cookiePrefix).toBe("organisasiku");

    const { GET } = toNextJsHandler(prodAuth);
    const okResponse = await GET(new Request("https://organisasiku.example.invalid/api/auth/ok"));
    expect(okResponse.status).toBe(200);
    const body = (await okResponse.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it("disables secure-only cookies in local development mode", () => {
    const devAuth = createAuth({
      db,
      env: {
        BETTER_AUTH_SECRET: "a-very-secure-secret-key-with-at-least-32-characters",
        BETTER_AUTH_URL: "http://localhost:3000",
        NODE_ENV: "development",
      },
    });

    expect(devAuth.options.advanced?.useSecureCookies).toBe(false);
  });
});
