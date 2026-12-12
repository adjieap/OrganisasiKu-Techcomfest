import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig, { securityHeaders } from "../next.config";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as authGet, POST as authPost } from "@/app/api/auth/[...all]/route";
import { resetAuthCache } from "@/lib/auth/config";
import { closeDb } from "@/lib/db";
import { logServerError } from "@/lib/logging/logger";

describe("Public health endpoint, security headers, auth route errors, and safe logging", () => {
  afterEach(async () => {
    resetAuthCache();
    await closeDb();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("returns only generic { status: 'ok' } from /api/health without leaking metadata", async () => {
    const response = healthGet();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ status: "ok" });
    expect(Object.keys(body)).toEqual(["status"]);
  });

  it("configures baseline HTTP security headers in next.config.ts", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers?.();
    expect(rules).toBeDefined();
    expect(rules?.[0]?.source).toBe("/(.*)");
    const keys = rules?.[0]?.headers.map((h) => h.key) ?? [];
    expect(keys).toContain("X-Content-Type-Options");
    expect(keys).toContain("X-Frame-Options");
    expect(keys).toContain("Referrer-Policy");
    expect(keys).toContain("Permissions-Policy");
    expect(securityHeaders.length).toBeGreaterThanOrEqual(4);
  });

  it("returns redacted 500 error from GET and POST /api/auth/[...all] and logs safely when env is missing", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    vi.stubEnv("BETTER_AUTH_URL", "");
    vi.stubEnv("DATABASE_URL", "");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const getRes = await authGet(new Request("http://localhost:3000/api/auth/ok"));
    expect(getRes.status).toBe(500);
    const getBody = (await getRes.json()) as { error: { code: string; message: string } };
    expect(getBody.error.code).toBe("CONFIGURATION_ERROR");
    expect(getBody.error.message).toBe("An internal server error occurred.");

    const postRes = await authPost(
      new Request("http://localhost:3000/api/auth/sign-in/email", { method: "POST" })
    );
    expect(postRes.status).toBe(500);
    const postBody = (await postRes.json()) as { error: { code: string; message: string } };
    expect(postBody.error.code).toBe("CONFIGURATION_ERROR");
    expect(postBody.error.message).toBe("An internal server error occurred.");
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });

  it("recursively redacts secrets across strings, nested objects, and arrays in structured server logs", () => {
    const loggedLines: string[] = [];
    const entry = logServerError(
      "test.failure",
      new Error(
        "Connection failed for postgresql://admin:topsecret@ep.neon.tech/db with re_live_secret_123 and Bearer jwt.token.here"
      ),
      {
        route: "/api/test",
        password: "my-password",
        apiKey: "re_another_secret",
        authorization: "Bearer abc.def",
        safeField: "visible-value",
        // Regression test (Audit M-4): secrets inside arrays and nested array objects
        items: [
          "Bearer array.jwt.secret",
          "postgresql://arruser:arrpass@ep.neon.tech/db",
          { nestedToken: "should-be-redacted", note: "re_array_key_456" },
        ],
      },
      (line) => loggedLines.push(line)
    );

    expect(loggedLines).toHaveLength(1);
    const raw = loggedLines[0]!;
    expect(raw).not.toContain("topsecret");
    expect(raw).not.toContain("re_live_secret_123");
    expect(raw).not.toContain("jwt.token.here");
    expect(raw).not.toContain("my-password");
    expect(raw).not.toContain("re_another_secret");
    expect(raw).not.toContain("array.jwt.secret");
    expect(raw).not.toContain("arrpass");
    expect(raw).not.toContain("should-be-redacted");
    expect(raw).not.toContain("re_array_key_456");
    expect(entry.context.password).toBe("[REDACTED]");
    expect(entry.context.apiKey).toBe("[REDACTED]");
    expect(entry.context.authorization).toBe("[REDACTED]");
    expect(entry.context.safeField).toBe("visible-value");
  });
});
