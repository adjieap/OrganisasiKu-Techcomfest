import { afterEach, describe, expect, it, vi } from "vitest";
import { toNextJsHandler } from "better-auth/next-js";
import { createAuth, getAuth, resetAuthCache } from "@/lib/auth/config";
import { closeDb, createDbHandle, type ManagedDatabaseHandle } from "@/lib/db";

const TEST_NEON_URL =
  "postgresql://user:pass@ep-test-pooler.ap-southeast-1.aws.neon.tech/organisasiku?sslmode=require";
const TEST_SECRET_A = "k9xP2mQ8vL4nR7tW1yB5cF0hJ6sD3zA9";
const TEST_SECRET_B = "z1A9b2C8d3E7f4G6h5I0j9K8l7M6n5O4"; // same length (32 chars)

describe("Better Auth + Drizzle + Next.js boundary", () => {
  const handlesToClose: ManagedDatabaseHandle[] = [];

  afterEach(async () => {
    resetAuthCache();
    while (handlesToClose.length > 0) {
      const handle = handlesToClose.pop();
      await handle?.pool.end();
    }
    await closeDb();
    vi.unstubAllEnvs();
  });

  it("configures trustedOrigins, secure cookies in prod, and responds on /api/auth/ok", async () => {
    const handle = createDbHandle(TEST_NEON_URL, "test");
    handlesToClose.push(handle);

    const prodAuth = createAuth({
      db: handle.db,
      env: {
        BETTER_AUTH_SECRET: TEST_SECRET_A,
        BETTER_AUTH_URL: "https://organisasiku.id",
        BETTER_AUTH_TRUSTED_ORIGINS: ["https://staging.organisasiku.id"],
        NODE_ENV: "production",
      },
    });

    expect(prodAuth.options.advanced?.useSecureCookies).toBe(true);
    expect(prodAuth.options.advanced?.cookiePrefix).toBe("organisasiku");
    expect(prodAuth.options.trustedOrigins).toEqual([
      "https://organisasiku.id",
      "https://staging.organisasiku.id",
    ]);

    const { GET } = toNextJsHandler(prodAuth);
    const okResponse = await GET(new Request("https://organisasiku.id/api/auth/ok"));
    expect(okResponse.status).toBe(200);
    const body = (await okResponse.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it("caches getAuth singleton and invalidates on same-length secret rotation or closeDb", async () => {
    vi.stubEnv("DATABASE_URL", TEST_NEON_URL);
    vi.stubEnv("BETTER_AUTH_SECRET", TEST_SECRET_A);
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
    vi.stubEnv("NODE_ENV", "test");

    const auth1 = getAuth();
    const auth2 = getAuth();
    expect(auth1).toBe(auth2);

    // Regression test (Audit M-2): rotating secret to another 32-char value invalidates cache
    vi.stubEnv("BETTER_AUTH_SECRET", TEST_SECRET_B);
    const auth3 = getAuth();
    expect(auth3).not.toBe(auth1);

    // Regression test (Audit M-2): closeDb() invalidates cached auth bound to closed pool
    await closeDb();
    const auth4 = getAuth();
    expect(auth4).not.toBe(auth3);
  });
});
