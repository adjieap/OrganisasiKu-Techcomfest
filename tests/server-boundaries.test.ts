import { describe, expect, it } from "vitest";
import { createDb } from "@/lib/db";
import {
  ConfigurationError,
  ForbiddenError,
  toSafeErrorPayload,
  UnauthorizedError,
} from "@/lib/errors/app-error";
import {
  assertMutableArchiveState,
  assertWorkspaceScopeMatch,
  requireAuthenticatedActor,
} from "@/server/policies/base";
import { assertScopedRepositoryContext } from "@/server/repositories/base";
import { getFoundationHealth } from "@/server/services/health.service";

describe("Server architecture, error redaction, and boundary guards", () => {
  it("redacts internal configuration and unknown error messages from HTTP responses", () => {
    const configPayload = toSafeErrorPayload(
      new ConfigurationError("DATABASE_URL secret=postgres://admin:supersecret@host/db")
    );
    expect(configPayload.statusCode).toBe(500);
    expect(configPayload.body.error.code).toBe("CONFIGURATION_ERROR");
    expect(configPayload.body.error.message).not.toContain("supersecret");

    const unknownPayload = toSafeErrorPayload(new Error("Internal stack trace detail"));
    expect(unknownPayload.statusCode).toBe(500);
    expect(unknownPayload.body.error.code).toBe("INTERNAL_ERROR");
    expect(unknownPayload.body.error.message).not.toContain("Internal stack trace detail");
  });

  it("preserves safe client-facing 401 and 403 error messages", () => {
    const unauth = toSafeErrorPayload(new UnauthorizedError("Sign in required."));
    expect(unauth.statusCode).toBe(401);
    expect(unauth.body.error.message).toBe("Sign in required.");

    const forbidden = toSafeErrorPayload(new ForbiddenError("Cross-workspace denied."));
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.body.error.message).toBe("Cross-workspace denied.");
  });

  it("enforces authentication, workspace scope, and read-only archive guards", () => {
    expect(() => requireAuthenticatedActor(null)).toThrow(UnauthorizedError);

    const actor = requireAuthenticatedActor({
      userId: "user-1",
      email: "ketua@example.invalid",
      name: "Ketua Organisasi",
    });
    expect(actor.userId).toBe("user-1");

    expect(() =>
      assertWorkspaceScopeMatch("ws-other", { workspaceId: "ws-hmif" })
    ).toThrow(ForbiddenError);
    expect(() =>
      assertWorkspaceScopeMatch("ws-hmif", { workspaceId: "ws-hmif" })
    ).not.toThrow();

    expect(() => assertMutableArchiveState(new Date("2026-10-01T00:00:00Z"))).toThrow(
      ForbiddenError
    );
    expect(() => assertMutableArchiveState(null)).not.toThrow();
  });

  it("requires authenticated actor and workspace scope on scoped repository contexts", () => {
    const db = createDb("postgresql://user:pass@localhost:5432/organisasiku?sslmode=require");
    const actor = { userId: "u-1", email: "u@example.invalid", name: "User" };

    expect(() => assertScopedRepositoryContext({ db, scope: { workspaceId: "ws-1" } })).toThrow(
      UnauthorizedError
    );
    expect(() => assertScopedRepositoryContext({ db, actor })).toThrow(ForbiddenError);
    expect(() =>
      assertScopedRepositoryContext({ db, actor, scope: { workspaceId: "ws-1" } })
    ).not.toThrow();
  });

  it("returns health readiness flags without leaking secret values", () => {
    const health = getFoundationHealth({
      DATABASE_URL: "postgresql://secret-user:secret-pass@host/db",
      BETTER_AUTH_SECRET: "a-very-secure-secret-key-with-at-least-32-characters",
      BETTER_AUTH_URL: "http://localhost:3000",
      RESEND_API_KEY: "re_secret_12345",
      EMAIL_FROM: "OrganisasiKu <noreply@example.invalid>",
    });
    const serialized = JSON.stringify(health);
    expect(health.configuration).toEqual({
      databaseConfigured: true,
      authConfigured: true,
      emailConfigured: true,
    });
    expect(serialized).not.toContain("secret-pass");
    expect(serialized).not.toContain("re_secret_12345");
  });
});
