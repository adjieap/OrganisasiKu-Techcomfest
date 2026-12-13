import { describe, expect, it, vi } from "vitest";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import {
  buildSafeLoginRedirectUrl,
  enforceProductionRouteAccess,
} from "@/lib/auth/server-guard";
import type { DatabaseClient } from "@/lib/db";
import { resolveAppRuntimeMode } from "@/lib/env/runtime-mode";
import {
  ConfigurationError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/errors/app-error";
import {
  createWorkspaceSchema,
  getInitialCreatorRoleForMode,
  slugifyWorkspaceName,
} from "@/lib/validation/workspace";
import { isVerifiedWritableContext } from "@/server/policies/base";
import {
  authorizeWorkspaceAdminWrite,
  authorizeWorkspaceRead,
  type WorkspaceMembershipLookupRow,
} from "@/server/policies/workspace-auth";
import {
  createWorkspaceWithInitialMember,
  listWorkspacesForActor,
  updateWorkspaceSettingsByAuthorizedContext,
} from "@/server/repositories/workspace.repository";
import { createUserWorkspace } from "@/server/services/workspace.service";
import {
  isWorkspaceRole,
  type AuthenticatedActor,
  type WorkspaceRole,
} from "@/types/domain";
import type { WorkspaceSummaryDTO } from "@/types/workspace";

const ACTOR_A: AuthenticatedActor = {
  userId: "user-a",
  email: "nadia@hmif.undip.ac.id",
  name: "Nadia Kusuma",
};

const FAKE_DB = {} as DatabaseClient;

const SAMPLE_WORKSPACE_DTO: WorkspaceSummaryDTO = {
  id: "ws-1",
  name: "HMIF UNDIP",
  slug: "hmif-undip",
  mode: "organization",
  description: "Himpunan Mahasiswa Informatika",
  activePeriod: "2026/2027",
  role: "admin_ketua_organisasi",
  canManageSettings: true,
  activeMemberCount: 1,
  createdByUserId: ACTOR_A.userId,
  creatorName: ACTOR_A.name,
  createdAt: "2026-05-15T00:00:00.000Z",
  updatedAt: "2026-05-15T00:00:00.000Z",
};

function makeSession(actor: AuthenticatedActor = ACTOR_A) {
  return async () => ({
    actor,
    sessionId: "sess-1",
    expiresAt: new Date(Date.now() + 60_000),
  });
}

class RedirectThrown extends Error {
  public readonly destination: string;
  constructor(destination: string) {
    super(`NEXT_REDIRECT:${destination}`);
    this.destination = destination;
  }
}

function mockRedirect(destination: string): never {
  throw new RedirectThrown(destination);
}

describe("Runtime mode, role scope & safe redirect security", () => {
  it("never enables local demo mode in NODE_ENV=production", () => {
    expect(
      resolveAppRuntimeMode({
        NODE_ENV: "production",
        ORGANISASIKU_APP_MODE: "demo",
      })
    ).toBe("production_auth");
  });

  it("respects explicit auth mode in development without falling back to demo", () => {
    expect(
      resolveAppRuntimeMode({
        NODE_ENV: "development",
        ORGANISASIKU_APP_MODE: "auth",
      })
    ).toBe("production_auth");
  });

  it("uses local_demo in development when Neon/auth env is not provisioned", () => {
    expect(resolveAppRuntimeMode({ NODE_ENV: "development" })).toBe("local_demo");
  });

  it("distinguishes workspace-scoped roles from event/division-scoped roles", () => {
    expect(isWorkspaceRole("admin_ketua_organisasi")).toBe(true);
    expect(isWorkspaceRole("anggota_internal")).toBe(true);
    expect(isWorkspaceRole("ketua_panitia_independen")).toBe(true);

    expect(isWorkspaceRole("ketua_panitia")).toBe(false);
    expect(isWorkspaceRole("koordinator_divisi")).toBe(false);
    expect(isWorkspaceRole("panitia_eksternal")).toBe(false);
  });

  it("blocks open redirects and auth loops", () => {
    expect(sanitizeRedirectPath("/kegiatan")).toBe("/kegiatan");
    expect(sanitizeRedirectPath("/pengaturan?tab=profil")).toBe(
      "/pengaturan?tab=profil"
    );
    expect(sanitizeRedirectPath("https://evil.example/phish")).toBe("/");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.example")).toBe("/");
    expect(sanitizeRedirectPath("/login")).toBe("/");
    expect(sanitizeRedirectPath("/register?next=/")).toBe("/");

    expect(buildSafeLoginRedirectUrl("/")).toBe("/login");
    expect(buildSafeLoginRedirectUrl("/pengaturan")).toBe(
      "/login?next=%2Fpengaturan"
    );
    expect(buildSafeLoginRedirectUrl("//evil.example")).toBe("/login");
  });
});

describe("Server-side authentication redirects (M-2)", () => {
  it("yields cleanly without redirecting in local_demo mode", async () => {
    const redirectSpy = vi.fn(mockRedirect);
    const result = await enforceProductionRouteAccess(
      { pathname: "/" },
      {
        resolveMode: () => "local_demo",
        redirectFn: redirectSpy,
      }
    );
    expect(result).toEqual({ mode: "local_demo" });
    expect(redirectSpy).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated production_auth requests server-side to /login with safe next param", async () => {
    await expect(
      enforceProductionRouteAccess(
        { pathname: "/pengaturan" },
        {
          resolveMode: () => "production_auth",
          getSession: async () => null,
          redirectFn: mockRedirect,
        }
      )
    ).rejects.toMatchObject({ destination: "/login?next=%2Fpengaturan" });

    await expect(
      enforceProductionRouteAccess(
        { pathname: "/" },
        {
          resolveMode: () => "production_auth",
          getSession: async () => null,
          redirectFn: mockRedirect,
        }
      )
    ).rejects.toMatchObject({ destination: "/login" });
  });

  it("redirects authenticated zero-workspace users to /onboarding without looping on /onboarding", async () => {
    await expect(
      enforceProductionRouteAccess(
        { pathname: "/kegiatan" },
        {
          resolveMode: () => "production_auth",
          getSession: makeSession(),
          listWorkspaces: async () => [],
          redirectFn: mockRedirect,
        }
      )
    ).rejects.toMatchObject({ destination: "/onboarding" });

    const onboardingResult = await enforceProductionRouteAccess(
      { pathname: "/onboarding", requireWorkspace: false },
      {
        resolveMode: () => "production_auth",
        getSession: makeSession(),
        listWorkspaces: async () => [],
        redirectFn: mockRedirect,
      }
    );
    expect(onboardingResult.mode).toBe("production_auth");
    if (onboardingResult.mode === "production_auth" && !onboardingResult.configError) {
      expect(onboardingResult.workspaces).toHaveLength(0);
    }
  });

  it("redirects workspace-owning users away from /onboarding unless create=1 is set", async () => {
    await expect(
      enforceProductionRouteAccess(
        {
          pathname: "/onboarding",
          requireWorkspace: false,
          allowWhenHasWorkspaces: false,
        },
        {
          resolveMode: () => "production_auth",
          getSession: makeSession(),
          listWorkspaces: async () => [SAMPLE_WORKSPACE_DTO],
          redirectFn: mockRedirect,
        }
      )
    ).rejects.toMatchObject({ destination: "/" });

    const allowCreate = await enforceProductionRouteAccess(
      {
        pathname: "/onboarding",
        requireWorkspace: false,
        allowWhenHasWorkspaces: true,
      },
      {
        resolveMode: () => "production_auth",
        getSession: makeSession(),
        listWorkspaces: async () => [SAMPLE_WORKSPACE_DTO],
        redirectFn: mockRedirect,
      }
    );
    expect(allowCreate.mode).toBe("production_auth");
    if (allowCreate.mode === "production_auth" && !allowCreate.configError) {
      expect(allowCreate.workspaces).toHaveLength(1);
    }
  });

  it("returns configError without falling back to demo or looping when server config fails", async () => {
    const redirectSpy = vi.fn(mockRedirect);
    const result = await enforceProductionRouteAccess(
      { pathname: "/" },
      {
        resolveMode: () => "production_auth",
        getSession: async () => {
          throw new ConfigurationError("Missing DATABASE_URL");
        },
        redirectFn: redirectSpy,
      }
    );
    expect(result).toEqual({ mode: "production_auth", configError: true });
    expect(redirectSpy).not.toHaveBeenCalled();
  });
});

describe("Workspace schema validation & role self-elevation prevention", () => {
  it("rejects client-supplied role fields via strict schema validation", () => {
    const res = createWorkspaceSchema.safeParse({
      name: "BEM FSM UNDIP",
      slug: "bem-fsm-undip",
      mode: "organization",
      role: "admin_ketua_organisasi",
    });
    expect(res.success).toBe(false);
  });

  it("rejects reserved system slugs and invalid characters", () => {
    expect(
      createWorkspaceSchema.safeParse({
        name: "Login Org",
        slug: "login",
        mode: "organization",
      }).success
    ).toBe(false);

    expect(
      createWorkspaceSchema.safeParse({
        name: "Invalid Slug",
        slug: "Bad_Slug!",
        mode: "organization",
      }).success
    ).toBe(false);

    expect(slugifyWorkspaceName("BEM FSM UNDIP 2026/2027!")).toBe(
      "bem-fsm-undip-2026-2027"
    );
  });

  it("maps creator initial role strictly from workspace mode", () => {
    expect(getInitialCreatorRoleForMode("organization")).toBe(
      "admin_ketua_organisasi"
    );
    expect(getInitialCreatorRoleForMode("independent")).toBe(
      "ketua_panitia_independen"
    );
  });
});

describe("Database-backed workspace authorization boundaries (M-1)", () => {
  it("fails closed with UnauthorizedError when session is missing", async () => {
    await expect(
      authorizeWorkspaceRead("ws-1", {
        requireSession: async () => {
          throw new UnauthorizedError("Sign in required.");
        },
        getDatabase: () => FAKE_DB,
      })
    ).rejects.toThrow(UnauthorizedError);
  });

  it("fails closed with ForbiddenError on cross-workspace access (no membership row)", async () => {
    await expect(
      authorizeWorkspaceRead("ws-foreign", {
        requireSession: makeSession(),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => null,
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      authorizeWorkspaceAdminWrite("ws-foreign", {
        requireSession: makeSession(),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => null,
      })
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects inactive or revoked memberships", async () => {
    for (const status of ["inactive", "revoked"] as const) {
      const row: WorkspaceMembershipLookupRow = {
        workspaceId: "ws-1",
        workspaceMode: "organization",
        memberRole: "admin_ketua_organisasi",
        memberStatus: status,
      };
      await expect(
        authorizeWorkspaceRead("ws-1", {
          requireSession: makeSession(),
          getDatabase: () => FAKE_DB,
          loadMembership: async () => row,
        })
      ).rejects.toThrow(ForbiddenError);

      await expect(
        authorizeWorkspaceAdminWrite("ws-1", {
          requireSession: makeSession(),
          getDatabase: () => FAKE_DB,
          loadMembership: async () => row,
        })
      ).rejects.toThrow(ForbiddenError);
    }
  });

  it("allows active anggota_internal to read workspace (canManageSettings=false) but blocks admin writes", async () => {
    const row: WorkspaceMembershipLookupRow = {
      workspaceId: "ws-org-1",
      workspaceMode: "organization",
      memberRole: "anggota_internal",
      memberStatus: "active",
    };

    const readCtx = await authorizeWorkspaceRead("ws-org-1", {
      requireSession: makeSession(),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => row,
    });
    expect(readCtx.auth.workspaceId).toBe("ws-org-1");
    expect(readCtx.auth.canManageSettings).toBe(false);

    await expect(
      authorizeWorkspaceAdminWrite("ws-org-1", {
        requireSession: makeSession(),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => row,
      })
    ).rejects.toThrow(ForbiddenError);
  });

  it("fails closed if an event- or division-scoped role ever appears on a workspace membership row", async () => {
    const nonWorkspaceRoles = [
      "ketua_panitia",
      "koordinator_divisi",
      "panitia_eksternal",
    ];

    for (const badRole of nonWorkspaceRoles) {
      const driftedRow = {
        workspaceId: "ws-org-1",
        workspaceMode: "organization" as const,
        memberRole: badRole as WorkspaceRole,
        memberStatus: "active" as const,
      };

      await expect(
        authorizeWorkspaceRead("ws-org-1", {
          requireSession: makeSession(),
          getDatabase: () => FAKE_DB,
          loadMembership: async () => driftedRow,
        })
      ).rejects.toThrow(ForbiddenError);

      await expect(
        authorizeWorkspaceAdminWrite("ws-org-1", {
          requireSession: makeSession(),
          getDatabase: () => FAKE_DB,
          loadMembership: async () => driftedRow,
        })
      ).rejects.toThrow(ForbiddenError);
    }
  });

  it("grants sealed WritableWorkspaceContext to active workspace admins matching workspace mode", async () => {
    const orgAdminRow: WorkspaceMembershipLookupRow = {
      workspaceId: "ws-org-1",
      workspaceMode: "organization",
      memberRole: "admin_ketua_organisasi",
      memberStatus: "active",
    };

    const orgWrite = await authorizeWorkspaceAdminWrite("ws-org-1", {
      requireSession: makeSession(),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => orgAdminRow,
    });
    expect(isVerifiedWritableContext(orgWrite.auth)).toBe(true);
    expect(orgWrite.auth.role).toBe("admin_ketua_organisasi");

    const indepRow: WorkspaceMembershipLookupRow = {
      workspaceId: "ws-indep-1",
      workspaceMode: "independent",
      memberRole: "ketua_panitia_independen",
      memberStatus: "active",
    };

    const indepWrite = await authorizeWorkspaceAdminWrite("ws-indep-1", {
      requireSession: makeSession(),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => indepRow,
    });
    expect(isVerifiedWritableContext(indepWrite.auth)).toBe(true);
    expect(indepWrite.auth.role).toBe("ketua_panitia_independen");
  });

  it("rejects mismatched mode and role combinations in database rows", async () => {
    await expect(
      authorizeWorkspaceRead("ws-mismatch", {
        requireSession: makeSession(),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => ({
          workspaceId: "ws-mismatch",
          workspaceMode: "organization",
          memberRole: "ketua_panitia_independen",
          memberStatus: "active",
        }),
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      authorizeWorkspaceRead("ws-mismatch-2", {
        requireSession: makeSession(),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => ({
          workspaceId: "ws-mismatch-2",
          workspaceMode: "independent",
          memberRole: "admin_ketua_organisasi",
          memberStatus: "active",
        }),
      })
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("Transactional workspace creation, defense-in-depth listing & TOCTOU guard", () => {
  it("filters unexpected or incompatible rows defensively in listWorkspacesForActor", async () => {
    const now = new Date("2026-05-15T00:00:00.000Z");
    const mockDb = {
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            innerJoin: () => ({
              where: () => ({
                orderBy: async () => [
                  {
                    id: "ws-valid",
                    name: "HMIF UNDIP",
                    slug: "hmif-undip",
                    mode: "organization",
                    description: "",
                    activePeriod: "2026/2027",
                    role: "admin_ketua_organisasi",
                    createdByUserId: ACTOR_A.userId,
                    creatorName: ACTOR_A.name,
                    createdAt: now,
                    updatedAt: now,
                  },
                  {
                    id: "ws-bad-external",
                    name: "Foreign Org",
                    slug: "foreign-org",
                    mode: "organization",
                    description: "",
                    activePeriod: null,
                    role: "panitia_eksternal",
                    createdByUserId: "other",
                    creatorName: "Other",
                    createdAt: now,
                    updatedAt: now,
                  },
                  {
                    id: "ws-bad-mismatch",
                    name: "Mismatched Indep",
                    slug: "mismatched-indep",
                    mode: "independent",
                    description: "",
                    activePeriod: null,
                    role: "admin_ketua_organisasi",
                    createdByUserId: "other",
                    creatorName: "Other",
                    createdAt: now,
                    updatedAt: now,
                  },
                ],
              }),
            }),
          }),
        }),
      }),
    } as unknown as DatabaseClient;

    const list = await listWorkspacesForActor(mockDb, ACTOR_A);
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe("ws-valid");
  });

  it("creates workspace and initial membership in one transaction and derives role server-side", async () => {
    const insertedValues: unknown[] = [];
    const now = new Date("2026-05-15T00:00:00.000Z");

    const mockTx = {
      insert: vi.fn().mockImplementation(() => ({
        values: (vals: unknown) => {
          insertedValues.push(vals);
          return {
            returning: async () => [
              {
                ...(vals as Record<string, unknown>),
                createdAt: now,
                updatedAt: now,
              },
            ],
          };
        },
      })),
    };

    const mockDb = {
      transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as DatabaseClient;

    const created = await createWorkspaceWithInitialMember(mockDb, ACTOR_A, {
      name: "Panitia Dies Natalis",
      slug: "panitia-dies-natalis",
      mode: "independent",
      description: "Panitia mandiri",
      activePeriod: "2026",
    });

    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
    expect(insertedValues).toHaveLength(2);
    expect(created.role).toBe("ketua_panitia_independen");
    expect(created.canManageSettings).toBe(true);
    expect(
      (insertedValues[1] as { role: string; status: string; userId: string })
        .role
    ).toBe("ketua_panitia_independen");
    expect((insertedValues[1] as { status: string }).status).toBe("active");
  });

  it("maps PostgreSQL unique slug violation (23505) to ConflictError", async () => {
    const mockDb = {
      transaction: vi.fn(async () => {
        const err = new Error("duplicate key value violates unique constraint");
        (err as { code?: string }).code = "23505";
        throw err;
      }),
    } as unknown as DatabaseClient;

    await expect(
      createWorkspaceWithInitialMember(mockDb, ACTOR_A, {
        name: "HMIF UNDIP",
        slug: "hmif-undip",
        mode: "organization",
        description: "",
        activePeriod: null,
      })
    ).rejects.toThrow(ConflictError);
  });

  it("rejects invalid createWorkspace payload with ValidationError before touching DB", async () => {
    const getDbSpy = vi.fn(() => FAKE_DB);
    await expect(
      createUserWorkspace(
        { name: "AB", slug: "ok-slug", mode: "organization" },
        { requireSession: makeSession(), getDatabase: getDbSpy }
      )
    ).rejects.toThrow(ValidationError);
    expect(getDbSpy).not.toHaveBeenCalled();
  });

  it("re-verifies active admin membership inside update transaction (TOCTOU protection)", async () => {
    const authCtx = await authorizeWorkspaceAdminWrite("ws-1", {
      requireSession: makeSession(),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => ({
        workspaceId: "ws-1",
        workspaceMode: "organization",
        memberRole: "admin_ketua_organisasi",
        memberStatus: "active",
      }),
    });

    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [], // membership revoked right before update
          }),
        }),
      }),
    };

    const mockDb = {
      transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as DatabaseClient;

    await expect(
      updateWorkspaceSettingsByAuthorizedContext(
        { db: mockDb, auth: authCtx.auth },
        { name: "Renamed Org", description: "Updated", activePeriod: "2026/2027" }
      )
    ).rejects.toThrow(ForbiddenError);
  });
});
