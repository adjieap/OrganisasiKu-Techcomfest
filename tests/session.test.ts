import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/lib/errors/app-error";

const mockGetSession = vi.fn();
const mockHeaders = vi.fn(async () => new Headers({ cookie: "organisasiku.session_token=abc" }));

vi.mock("next/headers", () => ({
  headers: () => mockHeaders(),
}));

vi.mock("@/lib/auth/config", () => ({
  getAuth: () => ({
    api: {
      getSession: mockGetSession,
    },
  }),
}));

import { getServerSession, requireServerSession } from "@/lib/auth/session";

describe("Server session retrieval boundary", () => {
  beforeEach(() => {
    mockGetSession.mockReset();
    mockHeaders.mockClear();
  });

  it("returns mapped actor and session metadata when authenticated", async () => {
    const expiresAt = new Date("2026-12-20T00:00:00Z");
    mockGetSession.mockResolvedValue({
      user: {
        id: "user-123",
        email: "ketua@hmif.example.invalid",
        name: "Ketua HMIF",
      },
      session: {
        id: "sess-999",
        expiresAt,
      },
    });

    const result = await getServerSession();
    expect(mockHeaders).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      actor: {
        userId: "user-123",
        email: "ketua@hmif.example.invalid",
        name: "Ketua HMIF",
      },
      sessionId: "sess-999",
      expiresAt,
    });

    const required = await requireServerSession();
    expect(required.actor.userId).toBe("user-123");
  });

  it("returns null from getServerSession and throws 401 from requireServerSession when unauthenticated", async () => {
    mockGetSession.mockResolvedValue(null);

    expect(await getServerSession()).toBeNull();
    await expect(requireServerSession()).rejects.toThrow(UnauthorizedError);
  });
});
