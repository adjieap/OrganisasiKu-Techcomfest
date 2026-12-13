import { describe, expect, it, vi } from "vitest";
import type { DatabaseClient } from "@/lib/db";
import type { EmailTransport } from "@/lib/email/types";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "@/lib/errors/app-error";
import {
  createWorkspaceInvitationSchema,
  invitationTokenSchema,
  updateWorkspaceMemberSchema,
} from "@/lib/validation/member";
import {
  authorizeWorkspaceAdminWrite,
  type WorkspaceMembershipLookupRow,
} from "@/server/policies/workspace-auth";
import {
  acceptInvitationByToken,
  createInvitationByAuthorizedContext,
  generateRawInvitationToken,
  hashInvitationToken,
  maskEmailForPreview,
  updateMemberByAuthorizedContext,
} from "@/server/repositories/member.repository";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  listWorkspaceInvitations,
  revokeWorkspaceInvitation,
  updateWorkspaceMember,
} from "@/server/services/member.service";
import type { AuthenticatedActor, WorkspaceRole } from "@/types/domain";

const ADMIN_ACTOR: AuthenticatedActor = {
  userId: "user-admin",
  email: "ketua@hmif.example.invalid",
  name: "Nadia Kusuma",
};

const MEMBER_ACTOR: AuthenticatedActor = {
  userId: "user-member",
  email: "ilham@hmif.example.invalid",
  name: "Ilham Ramadhan",
};

const FAKE_DB = {} as DatabaseClient;

function makeSession(actor: AuthenticatedActor = ADMIN_ACTOR) {
  return async () => ({
    actor,
    sessionId: `sess-${actor.userId}`,
    expiresAt: new Date("2026-12-31T00:00:00.000Z"),
  });
}

async function makeAdminCtx(options?: {
  mode?: "organization" | "independent";
  role?: WorkspaceRole;
  db?: DatabaseClient;
}) {
  const mode = options?.mode ?? "organization";
  const role =
    options?.role ??
    (mode === "independent"
      ? "ketua_panitia_independen"
      : "admin_ketua_organisasi");
  const membership: WorkspaceMembershipLookupRow = {
    workspaceId: "ws-1",
    workspaceMode: mode,
    memberRole: role,
    memberStatus: "active",
  };

  return authorizeWorkspaceAdminWrite("ws-1", {
    requireSession: makeSession(ADMIN_ACTOR),
    getDatabase: () => options?.db ?? FAKE_DB,
    loadMembership: async () => membership,
  });
}

describe("Member & Invitation Validation Schemas (Zod v4 strict)", () => {
  it("normalizes email to lowercase and rejects event/division roles", () => {
    const valid = createWorkspaceInvitationSchema.safeParse({
      email: "  Budi.Santoso@HMIF.Example.Invalid  ",
      role: "anggota_internal",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe("budi.santoso@hmif.example.invalid");
      expect(valid.data.role).toBe("anggota_internal");
    }

    // Event-scoped roles must NEVER enter workspace_invitation
    for (const forbiddenRole of [
      "ketua_panitia",
      "koordinator_divisi",
      "panitia_eksternal",
    ]) {
      const bad = createWorkspaceInvitationSchema.safeParse({
        email: "budi@example.invalid",
        role: forbiddenRole,
      });
      expect(bad.success).toBe(false);
    }

    // Rejects unknown forged fields (.strict())
    const extra = createWorkspaceInvitationSchema.safeParse({
      email: "budi@example.invalid",
      role: "anggota_internal",
      workspaceId: "ws-forged",
    });
    expect(extra.success).toBe(false);
  });

  it("requires at least one mutable field in updateWorkspaceMemberSchema and stays strict", () => {
    expect(updateWorkspaceMemberSchema.safeParse({}).success).toBe(false);
    expect(
      updateWorkspaceMemberSchema.safeParse({ role: "anggota_internal" }).success
    ).toBe(true);
    expect(
      updateWorkspaceMemberSchema.safeParse({ status: "revoked" }).success
    ).toBe(true);
    expect(
      updateWorkspaceMemberSchema.safeParse({
        role: "admin_ketua_organisasi",
        status: "active",
      }).success
    ).toBe(true);
    expect(
      updateWorkspaceMemberSchema.safeParse({
        role: "ketua_panitia",
      }).success
    ).toBe(false);
    expect(
      updateWorkspaceMemberSchema.safeParse({
        status: "active",
        userId: "forged-user",
      }).success
    ).toBe(false);
  });

  it("validates base64url invitation tokens and rejects malformed strings", () => {
    const token = generateRawInvitationToken();
    expect(invitationTokenSchema.safeParse(token).success).toBe(true);
    expect(invitationTokenSchema.safeParse("short").success).toBe(false);
    expect(
      invitationTokenSchema.safeParse("invalid/token+with=bad chars!").success
    ).toBe(false);
  });
});

describe("Invitation Token Hashing & Email Masking", () => {
  it("produces deterministic 64-char SHA-256 hex hashes and random unique tokens", () => {
    const t1 = generateRawInvitationToken();
    const t2 = generateRawInvitationToken();
    expect(t1).not.toBe(t2);
    const h1 = hashInvitationToken(t1);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(hashInvitationToken(t1)).toBe(h1);
    expect(hashInvitationToken(t2)).not.toBe(h1);
  });

  it("masks emails safely for unauthenticated preview", () => {
    expect(maskEmailForPreview("ilham@hmif.undip.ac.id")).toBe(
      "il***@hmif.undip.ac.id"
    );
    expect(maskEmailForPreview("ab@example.invalid")).toBe(
      "a***@example.invalid"
    );
  });
});

describe("Authorization Ordering in Member Service", () => {
  it("rejects unauthorized internal member with 403 BEFORE payload validation", async () => {
    const memberDeps = {
      requireSession: makeSession(MEMBER_ACTOR),
      getDatabase: () => FAKE_DB,
      loadMembership: async (): Promise<WorkspaceMembershipLookupRow> => ({
        workspaceId: "ws-1",
        workspaceMode: "organization",
        memberRole: "anggota_internal",
        memberStatus: "active",
      }),
    };

    // Intentionally invalid payloads: must STILL throw ForbiddenError, not ValidationError
    await expect(
      createWorkspaceInvitation("ws-1", { email: "not-an-email" }, memberDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateWorkspaceMember("ws-1", "mem-2", {}, memberDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      listWorkspaceInvitations("ws-1", memberDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      revokeWorkspaceInvitation("ws-1", "", memberDeps)
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects unauthenticated acceptWorkspaceInvitation with 401 BEFORE token validation", async () => {
    await expect(
      acceptWorkspaceInvitation("bad", {
        requireSession: async () => {
          throw new UnauthorizedError("Sign in required.");
        },
      })
    ).rejects.toThrow(UnauthorizedError);
  });
});

describe("Member Repository Security Invariants", () => {
  it("forbids self-modification in updateMemberByAuthorizedContext", async () => {
    let selectCall = 0;

    const mockTx = {
      select: () => ({
        from: () => {
          selectCall += 1;
          if (selectCall === 1) {
            return {
              where: () => ({ limit: async () => [{ id: "mem-admin" }] }),
            };
          }
          return {
            innerJoin: () => ({
              where: () => ({
                limit: async () => [
                  {
                    id: "mem-admin",
                    workspaceId: "ws-1",
                    userId: ADMIN_ACTOR.userId,
                    role: "admin_ketua_organisasi",
                    status: "active",
                    invitedByUserId: null,
                    name: ADMIN_ACTOR.name,
                    email: ADMIN_ACTOR.email,
                  },
                ],
              }),
            }),
          };
        },
      }),
    };

    const mockDb = {
      transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as DatabaseClient;

    const ctx = await makeAdminCtx({ db: mockDb });

    await expect(
      updateMemberByAuthorizedContext(ctx, "mem-admin", { status: "revoked" })
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects incompatible workspace mode/role in updateMemberByAuthorizedContext before opening DB", async () => {
    const mockDb = {
      transaction: vi.fn(),
    } as unknown as DatabaseClient;

    const ctx = await makeAdminCtx({ mode: "organization", db: mockDb });

    await expect(
      updateMemberByAuthorizedContext(ctx, "mem-2", {
        role: "ketua_panitia_independen",
      })
    ).rejects.toThrow(ForbiddenError);
    expect(mockDb.transaction).not.toHaveBeenCalled();
  });

  it("enforces Last-Admin Lock when attempting to demote or revoke the sole active admin", async () => {
    let selectCall = 0;

    const mockTx = {
      select: () => ({
        from: () => {
          selectCall += 1;
          if (selectCall === 1) {
            return {
              where: () => ({ limit: async () => [{ id: "mem-admin-actor" }] }),
            };
          }
          if (selectCall === 2) {
            return {
              innerJoin: () => ({
                where: () => ({
                  limit: async () => [
                    {
                      id: "mem-other-admin",
                      workspaceId: "ws-1",
                      userId: "user-other-admin",
                      role: "admin_ketua_organisasi",
                      status: "active",
                      invitedByUserId: null,
                      name: "Other Admin",
                      email: "other@example.invalid",
                    },
                  ],
                }),
              }),
            };
          }
          // Active admins query: only 1 active admin remains
          return {
            where: async () => [{ id: "mem-other-admin" }],
          };
        },
      }),
    };

    const mockDb = {
      transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as DatabaseClient;

    const ctx = await makeAdminCtx({ db: mockDb });

    await expect(
      updateMemberByAuthorizedContext(ctx, "mem-other-admin", {
        role: "anggota_internal",
      })
    ).rejects.toThrow(ConflictError);
  });

  it("rejects self-invitation and incompatible role in createInvitationByAuthorizedContext", async () => {
    const mockDb = { transaction: vi.fn() } as unknown as DatabaseClient;
    const ctx = await makeAdminCtx({ mode: "organization", db: mockDb });

    await expect(
      createInvitationByAuthorizedContext(ctx, {
        email: "new@example.invalid",
        role: "ketua_panitia_independen",
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      createInvitationByAuthorizedContext(ctx, {
        email: ADMIN_ACTOR.email.toUpperCase(),
        role: "anggota_internal",
      })
    ).rejects.toThrow(ConflictError);

    expect(mockDb.transaction).not.toHaveBeenCalled();
  });

  it("rejects inviting an already-active workspace member with ConflictError", async () => {
    let selectCall = 0;
    const mockTx = {
      select: () => ({
        from: () => {
          selectCall += 1;
          if (selectCall === 1) {
            return {
              where: () => ({ limit: async () => [{ id: "mem-admin" }] }),
            };
          }
          if (selectCall === 2) {
            return {
              where: () => ({ limit: async () => [{ name: "HMIF UNDIP" }] }),
            };
          }
          return {
            innerJoin: () => ({
              where: () => ({
                limit: async () => [{ memberId: "mem-existing" }],
              }),
            }),
          };
        },
      }),
    };

    const mockDb = {
      transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as DatabaseClient;

    const ctx = await makeAdminCtx({ db: mockDb });

    await expect(
      createInvitationByAuthorizedContext(ctx, {
        email: MEMBER_ACTOR.email,
        role: "anggota_internal",
      })
    ).rejects.toThrow(ConflictError);
  });

  it("rejects unknown, email-mismatched, and already-used invitations in acceptInvitationByToken", async () => {
    const rawToken = generateRawInvitationToken();
    const futureDate = new Date(Date.now() + 86_400_000);

    // 1. Unknown token -> NotFoundError
    const emptyDb = {
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          select: () => ({
            from: () => ({
              innerJoin: () => ({
                where: () => ({
                  limit: async () => [],
                }),
              }),
            }),
          }),
        })
      ),
    } as unknown as DatabaseClient;

    await expect(
      acceptInvitationByToken(emptyDb, MEMBER_ACTOR, rawToken)
    ).rejects.toThrow(NotFoundError);

    // 2. Email mismatch -> ForbiddenError
    const mismatchDb = {
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          select: () => ({
            from: () => ({
              innerJoin: () => ({
                where: () => ({
                  limit: async () => [
                    {
                      invitation: {
                        id: "inv-1",
                        workspaceId: "ws-1",
                        email: "someone-else@example.invalid",
                        role: "anggota_internal",
                        status: "pending",
                        invitedByUserId: ADMIN_ACTOR.userId,
                        expiresAt: futureDate,
                      },
                      workspaceName: "HMIF UNDIP",
                      workspaceSlug: "hmif-undip",
                      workspaceMode: "organization",
                    },
                  ],
                }),
              }),
            }),
          }),
        })
      ),
    } as unknown as DatabaseClient;

    await expect(
      acceptInvitationByToken(mismatchDb, MEMBER_ACTOR, rawToken)
    ).rejects.toThrow(ForbiddenError);

    // 3. Atomic conditional update returns [] (concurrent double-accept) -> ConflictError
    let doubleAcceptSelectCall = 0;
    const doubleAcceptDb = {
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          select: () => ({
            from: () => {
              doubleAcceptSelectCall += 1;
              if (doubleAcceptSelectCall === 1) {
                return {
                  innerJoin: () => ({
                    where: () => ({
                      limit: async () => [
                        {
                          invitation: {
                            id: "inv-1",
                            workspaceId: "ws-1",
                            email: MEMBER_ACTOR.email,
                            role: "anggota_internal",
                            status: "pending",
                            invitedByUserId: ADMIN_ACTOR.userId,
                            expiresAt: futureDate,
                          },
                          workspaceName: "HMIF UNDIP",
                          workspaceSlug: "hmif-undip",
                          workspaceMode: "organization",
                        },
                      ],
                    }),
                  }),
                };
              }
              return {
                where: () => ({
                  limit: async () => [
                    { status: "accepted", expiresAt: futureDate },
                  ],
                }),
              };
            },
          }),
          update: () => ({
            set: () => ({
              where: () => ({
                returning: async () => [], // lost concurrent race
              }),
            }),
          }),
        })
      ),
    } as unknown as DatabaseClient;

    await expect(
      acceptInvitationByToken(doubleAcceptDb, MEMBER_ACTOR, rawToken)
    ).rejects.toThrow(ConflictError);
  });
});

describe("Optional Resend Email Delivery in createWorkspaceInvitation", () => {
  function makeCreateInvitationMockDb() {
    const now = new Date("2026-05-15T00:00:00.000Z");
    const expires = new Date("2026-05-22T00:00:00.000Z");
    let selectCall = 0;

    const mockTx = {
      select: () => ({
        from: () => {
          selectCall += 1;
          if (selectCall === 1) {
            return {
              where: () => ({ limit: async () => [{ id: "mem-admin" }] }),
            };
          }
          if (selectCall === 2) {
            return {
              where: () => ({
                limit: async () => [{ name: 'HMIF <UNDIP> & "Tim"' }],
              }),
            };
          }
          return {
            innerJoin: () => ({
              where: () => ({ limit: async () => [] }),
            }),
          };
        },
      }),
      update: () => ({
        set: () => ({
          where: async () => [],
        }),
      }),
      insert: () => ({
        values: (vals: Record<string, unknown>) => ({
          returning: async () => [
            {
              ...vals,
              expiresAt: expires,
              createdAt: now,
              updatedAt: now,
            },
          ],
        }),
      }),
    };

    return {
      transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as DatabaseClient;
  }

  const baseDeps = (db: DatabaseClient) => ({
    requireSession: makeSession(ADMIN_ACTOR),
    getDatabase: () => db,
    loadMembership: async (): Promise<WorkspaceMembershipLookupRow> => ({
      workspaceId: "ws-1",
      workspaceMode: "organization",
      memberRole: "admin_ketua_organisasi",
      memberStatus: "active",
    }),
  });

  it("returns invitePath and skipped_unconfigured when email is not configured", async () => {
    const result = await createWorkspaceInvitation(
      "ws-1",
      { email: "baru@example.invalid", role: "anggota_internal" },
      baseDeps(makeCreateInvitationMockDb())
    );

    expect(result.invitePath).toMatch(/^\/undangan\/[A-Za-z0-9_-]{32,}$/);
    expect(result.emailDelivery).toBe("skipped_unconfigured");
    expect(result.invitation.email).toBe("baru@example.invalid");
  });

  it("sends HTML-escaped email and returns sent when transport succeeds", async () => {
    const sendSpy = vi.fn<EmailTransport["send"]>(async () => ({
      id: "email-1",
      provider: "mock",
    }));
    const mockTransport: EmailTransport = { send: sendSpy };

    const result = await createWorkspaceInvitation(
      "ws-1",
      { email: "baru@example.invalid", role: "anggota_internal" },
      {
        ...baseDeps(makeCreateInvitationMockDb()),
        email: {
          createTransport: () => ({
            transport: mockTransport,
            defaultFrom: "OrganisasiKu <noreply@organisasiku.app>",
          }),
          appBaseUrl: "https://organisasiku.example.app",
        },
      }
    );

    expect(result.emailDelivery).toBe("sent");
    expect(sendSpy).toHaveBeenCalledTimes(1);
    const firstArg = sendSpy.mock.calls[0]?.[0];
    expect(firstArg?.purpose).toBe("workspace_invitation");
    expect(firstArg?.to).toEqual(["baru@example.invalid"]);
    expect(firstArg?.html).toContain("&lt;UNDIP&gt;");
    expect(firstArg?.html).toContain(
      "https://organisasiku.example.app/undangan/"
    );
  });

  it("falls back gracefully with emailDelivery=failed while still returning invitePath when transport throws", async () => {
    const mockTransport: EmailTransport = {
      send: vi.fn(async () => {
        throw new Error("Resend 503 unavailable");
      }),
    };

    const result = await createWorkspaceInvitation(
      "ws-1",
      { email: "baru@example.invalid", role: "anggota_internal" },
      {
        ...baseDeps(makeCreateInvitationMockDb()),
        email: {
          createTransport: () => ({
            transport: mockTransport,
            defaultFrom: "OrganisasiKu <noreply@organisasiku.app>",
          }),
          appBaseUrl: "https://organisasiku.example.app",
        },
      }
    );

    expect(result.emailDelivery).toBe("failed");
    expect(result.invitePath).toMatch(/^\/undangan\/[A-Za-z0-9_-]{32,}$/);
  });
});
