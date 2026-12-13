import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/errors/app-error";
import type { WorkspaceSummaryDTO } from "@/types/workspace";

const mockGetServerSession = vi.fn();
const mockResolveAppRuntimeMode = vi.fn();
const mockListUserWorkspaces = vi.fn();
const mockCreateUserWorkspace = vi.fn();
const mockGetAuthorizedWorkspace = vi.fn();
const mockUpdateAuthorizedWorkspaceSettings = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));

vi.mock("@/lib/env/runtime-mode", () => ({
  resolveAppRuntimeMode: (...args: unknown[]) =>
    mockResolveAppRuntimeMode(...args),
}));

vi.mock("@/server/services/workspace.service", () => ({
  listUserWorkspaces: (...args: unknown[]) => mockListUserWorkspaces(...args),
  createUserWorkspace: (...args: unknown[]) => mockCreateUserWorkspace(...args),
  getAuthorizedWorkspace: (...args: unknown[]) =>
    mockGetAuthorizedWorkspace(...args),
  updateAuthorizedWorkspaceSettings: (...args: unknown[]) =>
    mockUpdateAuthorizedWorkspaceSettings(...args),
}));

import { GET as getSessionRoute } from "@/app/api/session/route";
import {
  GET as getWorkspacesRoute,
  POST as postWorkspacesRoute,
} from "@/app/api/workspaces/route";
import {
  GET as getWorkspaceDetailRoute,
  PATCH as patchWorkspaceDetailRoute,
} from "@/app/api/workspaces/[workspaceId]/route";

const SAMPLE_WORKSPACE: WorkspaceSummaryDTO = {
  id: "ws-hmif",
  name: "HMIF UNDIP",
  slug: "hmif-undip",
  mode: "organization",
  description: "Himpunan Mahasiswa Informatika",
  activePeriod: "2026/2027",
  role: "admin_ketua_organisasi",
  canManageSettings: true,
  activeMemberCount: 1,
  createdByUserId: "user-1",
  creatorName: "Nadia Kusuma",
  createdAt: "2026-05-15T00:00:00.000Z",
  updatedAt: "2026-05-15T00:00:00.000Z",
};

describe("HTTP Route Handlers — /api/session & /api/workspaces/*", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  describe("GET /api/session", () => {
    it("returns unauthenticated local_demo metadata in demo mode without calling server auth", async () => {
      mockResolveAppRuntimeMode.mockReturnValue("local_demo");

      const res = await getSessionRoute();
      expect(res.status).toBe(200);
      const body = (await res.json()) as Record<string, unknown>;
      expect(body).toEqual({
        mode: "local_demo",
        authenticated: false,
        user: null,
        expiresAt: null,
        workspaces: [],
      });
      expect(mockGetServerSession).not.toHaveBeenCalled();
    });

    it("returns unauthenticated response in production_auth when no session exists", async () => {
      mockResolveAppRuntimeMode.mockReturnValue("production_auth");
      mockGetServerSession.mockResolvedValue(null);

      const res = await getSessionRoute();
      expect(res.status).toBe(200);
      const body = (await res.json()) as Record<string, unknown>;
      expect(body.mode).toBe("production_auth");
      expect(body.authenticated).toBe(false);
      expect(body.workspaces).toEqual([]);
    });

    it("returns authenticated session and active workspaces in production_auth", async () => {
      const expiresAt = new Date("2026-05-22T00:00:00.000Z");
      mockResolveAppRuntimeMode.mockReturnValue("production_auth");
      mockGetServerSession.mockResolvedValue({
        actor: {
          userId: "user-1",
          email: "nadia@hmif.undip.ac.id",
          name: "Nadia Kusuma",
        },
        sessionId: "sess-1",
        expiresAt,
      });
      mockListUserWorkspaces.mockResolvedValue([SAMPLE_WORKSPACE]);

      const res = await getSessionRoute();
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        authenticated: boolean;
        user: { userId: string };
        expiresAt: string;
        workspaces: WorkspaceSummaryDTO[];
      };
      expect(body.authenticated).toBe(true);
      expect(body.user.userId).toBe("user-1");
      expect(body.expiresAt).toBe(expiresAt.toISOString());
      expect(body.workspaces).toHaveLength(1);
    });

    it("maps unexpected errors to safe 500 response without leaking secrets", async () => {
      mockResolveAppRuntimeMode.mockReturnValue("production_auth");
      mockGetServerSession.mockRejectedValue(
        new Error("DATABASE_URL=postgres://secret@host/db connection failed")
      );

      const res = await getSessionRoute();
      expect(res.status).toBe(500);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe("INTERNAL_ERROR");
      expect(body.error.message).not.toContain("secret");
      expect(body.error.message).not.toContain("postgres://");
    });
  });

  describe("GET & POST /api/workspaces", () => {
    it("returns 401 when listing workspaces unauthenticated", async () => {
      mockListUserWorkspaces.mockRejectedValue(
        new UnauthorizedError("Authentication required.")
      );

      const res = await getWorkspacesRoute();
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("UNAUTHORIZED");
    });

    it("returns 200 with workspaces for authenticated user", async () => {
      mockListUserWorkspaces.mockResolvedValue([SAMPLE_WORKSPACE]);

      const res = await getWorkspacesRoute();
      expect(res.status).toBe(200);
      const body = (await res.json()) as { workspaces: WorkspaceSummaryDTO[] };
      expect(body.workspaces).toEqual([SAMPLE_WORKSPACE]);
    });

    it("returns 400 on malformed JSON in POST /api/workspaces", async () => {
      const req = new Request("http://localhost:3000/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad-json",
      });

      const res = await postWorkspacesRoute(req);
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(mockCreateUserWorkspace).not.toHaveBeenCalled();
    });

    it("maps validation error (400), duplicate slug (409), and unauthenticated (401) in POST /api/workspaces", async () => {
      mockCreateUserWorkspace.mockRejectedValueOnce(
        new ValidationError("Slug tidak valid.")
      );
      const res400 = await postWorkspacesRoute(
        new Request("http://localhost:3000/api/workspaces", {
          method: "POST",
          body: JSON.stringify({ name: "X", slug: "login" }),
        })
      );
      expect(res400.status).toBe(400);

      mockCreateUserWorkspace.mockRejectedValueOnce(
        new ConflictError("Slug ruang kerja sudah digunakan.")
      );
      const res409 = await postWorkspacesRoute(
        new Request("http://localhost:3000/api/workspaces", {
          method: "POST",
          body: JSON.stringify({ name: "HMIF", slug: "hmif-undip" }),
        })
      );
      expect(res409.status).toBe(409);

      mockCreateUserWorkspace.mockRejectedValueOnce(new UnauthorizedError());
      const res401 = await postWorkspacesRoute(
        new Request("http://localhost:3000/api/workspaces", {
          method: "POST",
          body: JSON.stringify({ name: "HMIF", slug: "hmif-undip" }),
        })
      );
      expect(res401.status).toBe(401);
    });

    it("returns 201 with created workspace on valid POST /api/workspaces", async () => {
      mockCreateUserWorkspace.mockResolvedValue(SAMPLE_WORKSPACE);

      const res = await postWorkspacesRoute(
        new Request("http://localhost:3000/api/workspaces", {
          method: "POST",
          body: JSON.stringify({
            name: "HMIF UNDIP",
            slug: "hmif-undip",
            mode: "organization",
          }),
        })
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as { workspace: WorkspaceSummaryDTO };
      expect(body.workspace.id).toBe("ws-hmif");
    });
  });

  describe("GET & PATCH /api/workspaces/[workspaceId]", () => {
    it("returns 401/403 on unauthorized GET /api/workspaces/[workspaceId]", async () => {
      mockGetAuthorizedWorkspace.mockRejectedValueOnce(new UnauthorizedError());
      const res401 = await getWorkspaceDetailRoute(
        new Request("http://localhost:3000/api/workspaces/ws-foreign"),
        { params: Promise.resolve({ workspaceId: "ws-foreign" }) }
      );
      expect(res401.status).toBe(401);

      mockGetAuthorizedWorkspace.mockRejectedValueOnce(
        new ForbiddenError("Cross-workspace access prohibited.")
      );
      const res403 = await getWorkspaceDetailRoute(
        new Request("http://localhost:3000/api/workspaces/ws-foreign"),
        { params: Promise.resolve({ workspaceId: "ws-foreign" }) }
      );
      expect(res403.status).toBe(403);
    });

    it("returns 200 with workspace detail for authorized member", async () => {
      mockGetAuthorizedWorkspace.mockResolvedValue(SAMPLE_WORKSPACE);

      const res = await getWorkspaceDetailRoute(
        new Request("http://localhost:3000/api/workspaces/ws-hmif"),
        { params: Promise.resolve({ workspaceId: "ws-hmif" }) }
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { workspace: WorkspaceSummaryDTO };
      expect(body.workspace.slug).toBe("hmif-undip");
    });

    it("returns 400 on malformed JSON and 403 on non-admin PATCH /api/workspaces/[workspaceId]", async () => {
      const badJsonRes = await patchWorkspaceDetailRoute(
        new Request("http://localhost:3000/api/workspaces/ws-hmif", {
          method: "PATCH",
          body: "not-json",
        }),
        { params: Promise.resolve({ workspaceId: "ws-hmif" }) }
      );
      expect(badJsonRes.status).toBe(400);
      expect(mockUpdateAuthorizedWorkspaceSettings).not.toHaveBeenCalled();

      mockUpdateAuthorizedWorkspaceSettings.mockRejectedValueOnce(
        new ForbiddenError("Workspace administrative privileges are required.")
      );
      const forbiddenRes = await patchWorkspaceDetailRoute(
        new Request("http://localhost:3000/api/workspaces/ws-hmif", {
          method: "PATCH",
          body: JSON.stringify({ name: "Attempted Rename", description: "" }),
        }),
        { params: Promise.resolve({ workspaceId: "ws-hmif" }) }
      );
      expect(forbiddenRes.status).toBe(403);
    });

    it("returns 200 with updated workspace on authorized admin PATCH", async () => {
      const updated = { ...SAMPLE_WORKSPACE, name: "HMIF FSM UNDIP" };
      mockUpdateAuthorizedWorkspaceSettings.mockResolvedValue(updated);

      const res = await patchWorkspaceDetailRoute(
        new Request("http://localhost:3000/api/workspaces/ws-hmif", {
          method: "PATCH",
          body: JSON.stringify({
            name: "HMIF FSM UNDIP",
            description: "Updated",
            activePeriod: "2026/2027",
          }),
        }),
        { params: Promise.resolve({ workspaceId: "ws-hmif" }) }
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { workspace: WorkspaceSummaryDTO };
      expect(body.workspace.name).toBe("HMIF FSM UNDIP");
    });
  });
});
