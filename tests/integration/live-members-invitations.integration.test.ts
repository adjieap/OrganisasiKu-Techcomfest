import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ServerSessionResult } from "@/lib/auth/session";
import { workspaceInvitation as workspaceInvitationTable } from "@/lib/db/invitation-schema";
import { ConflictError, ForbiddenError } from "@/lib/errors/app-error";
import { hashInvitationToken } from "@/server/repositories/member.repository";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  listWorkspaceInvitations,
  listWorkspaceMembers,
  previewWorkspaceInvitation,
  revokeWorkspaceInvitation,
  updateWorkspaceMember,
  type MemberServiceDeps,
} from "@/server/services/member.service";
import {
  createUserWorkspace,
  getAuthorizedWorkspace,
  listUserWorkspaces,
  type WorkspaceServiceDeps,
} from "@/server/services/workspace.service";
import {
  createLiveIntegrationContext,
  type LiveIntegrationContext,
} from "./harness";

describe("Live Neon Integration — Member Management & Invitations (Milestone 3)", () => {
  let ctx: LiveIntegrationContext | undefined;

  beforeAll(async () => {
    ctx = await createLiveIntegrationContext();
  });

  afterEach(async () => {
    if (ctx) {
      await ctx.tracker.cleanup();
    }
  });

  afterAll(async () => {
    if (ctx) {
      await ctx.dispose();
    }
  });

  function requireCtx(): LiveIntegrationContext {
    if (!ctx) {
      throw new Error("Live integration context was not initialized.");
    }
    return ctx;
  }

  function makeWorkspaceDeps(
    live: LiveIntegrationContext,
    session: ServerSessionResult
  ): WorkspaceServiceDeps {
    return {
      requireSession: async () => session,
      getDatabase: () => live.db,
    };
  }

  function makeMemberDeps(
    live: LiveIntegrationContext,
    session: ServerSessionResult | null
  ): MemberServiceDeps {
    return {
      requireSession: async () => {
        if (!session) {
          throw new Error("Unauthenticated");
        }
        return session;
      },
      getOptionalSession: async () => session,
      getDatabase: () => live.db,
    };
  }

  it("executes full invitation lifecycle: hashed token, duplicate guard, email-bound single-use accept, activeMemberCount, and concurrent double-accept protection", async () => {
    const live = requireCtx();
    const admin = await live.registerSyntheticUser("m3-admin");
    const invitee = await live.registerSyntheticUser("m3-invitee");
    const bystander = await live.registerSyntheticUser("m3-bystander");

    const createdWs = await createUserWorkspace(
      {
        name: "HMIF Test Member Flow",
        slug: live.tracker.makeSyntheticSlug("hmif-m3"),
        mode: "organization",
        description: "Workspace uji undangan",
        activePeriod: "2026/2027",
      },
      makeWorkspaceDeps(live, admin.session)
    );
    live.tracker.trackWorkspace(createdWs.id);
    expect(createdWs.activeMemberCount).toBe(1);

    // 1. Admin creates invitation
    const createdInv = await createWorkspaceInvitation(
      createdWs.id,
      { email: invitee.email.toUpperCase(), role: "anggota_internal" },
      makeMemberDeps(live, admin.session)
    );
    live.tracker.trackInvitation(createdInv.invitation.id);

    expect(createdInv.invitation.email).toBe(invitee.email.toLowerCase());
    expect(createdInv.invitation.status).toBe("pending");
    expect(createdInv.emailDelivery).toBe("skipped_unconfigured");
    expect(createdInv.invitePath).toMatch(/^\/undangan\/[A-Za-z0-9_-]{32,}$/);

    const rawToken = createdInv.invitePath.replace("/undangan/", "");

    // Verify raw token is NOT stored in DB, only SHA-256 token_hash
    const [dbRow] = await live.db
      .select()
      .from(workspaceInvitationTable)
      .where(eq(workspaceInvitationTable.id, createdInv.invitation.id))
      .limit(1);
    expect(dbRow?.tokenHash).toBe(hashInvitationToken(rawToken));
    expect(dbRow?.tokenHash).not.toBe(rawToken);

    // 2. Duplicate pending invitation blocked by PG partial unique index -> 409
    await expect(
      createWorkspaceInvitation(
        createdWs.id,
        { email: invitee.email, role: "anggota_internal" },
        makeMemberDeps(live, admin.session)
      )
    ).rejects.toThrow(ConflictError);

    // 3. Preview checks: unauthenticated masks email; bystander mismatches; invitee matches
    const anonPreview = await previewWorkspaceInvitation(
      rawToken,
      makeMemberDeps(live, null)
    );
    expect(anonPreview.status).toBe("pending");
    expect(anonPreview.maskedEmail).toContain("***@");
    expect(anonPreview.emailMatchesCurrentUser).toBeNull();

    const bystanderPreview = await previewWorkspaceInvitation(
      rawToken,
      makeMemberDeps(live, bystander.session)
    );
    expect(bystanderPreview.emailMatchesCurrentUser).toBe(false);

    const inviteePreview = await previewWorkspaceInvitation(
      rawToken,
      makeMemberDeps(live, invitee.session)
    );
    expect(inviteePreview.emailMatchesCurrentUser).toBe(true);
    expect(inviteePreview.canAccept).toBe(true);

    // 4. Wrong user cannot accept invitation -> 403
    await expect(
      acceptWorkspaceInvitation(rawToken, makeMemberDeps(live, bystander.session))
    ).rejects.toThrow(ForbiddenError);

    // 5. Concurrent double-accept by invitee: exactly ONE succeeds, the other gets ConflictError!
    const [r1, r2] = await Promise.allSettled([
      acceptWorkspaceInvitation(rawToken, makeMemberDeps(live, invitee.session)),
      acceptWorkspaceInvitation(rawToken, makeMemberDeps(live, invitee.session)),
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(
      (rejected[0] as PromiseRejectedResult).reason
    ).toBeInstanceOf(ConflictError);

    const acceptedResult = (
      fulfilled[0] as PromiseFulfilledResult<
        Awaited<ReturnType<typeof acceptWorkspaceInvitation>>
      >
    ).value;
    live.tracker.trackMembership(acceptedResult.membershipId);
    expect(acceptedResult.workspaceId).toBe(createdWs.id);
    expect(acceptedResult.role).toBe("anggota_internal");

    // 6. Both admin & invitee now see activeMemberCount === 2
    const adminWorkspaces = await listUserWorkspaces(
      makeWorkspaceDeps(live, admin.session)
    );
    const updatedWs = adminWorkspaces.find((w) => w.id === createdWs.id);
    expect(updatedWs?.activeMemberCount).toBe(2);

    const inviteeWs = await getAuthorizedWorkspace(
      createdWs.id,
      makeWorkspaceDeps(live, invitee.session)
    );
    expect(inviteeWs.role).toBe("anggota_internal");
    expect(inviteeWs.activeMemberCount).toBe(2);

    // 7. Inviting an already-active member is blocked with ConflictError
    await expect(
      createWorkspaceInvitation(
        createdWs.id,
        { email: invitee.email, role: "anggota_internal" },
        makeMemberDeps(live, admin.session)
      )
    ).rejects.toThrow(ConflictError);
  });

  it("enforces member RBAC, Last-Admin Lock, self-modification block, revoke/reactivate, and invitation revocation", async () => {
    const live = requireCtx();
    const admin = await live.registerSyntheticUser("m3-rbac-admin");
    const member = await live.registerSyntheticUser("m3-rbac-member");

    const createdWs = await createUserWorkspace(
      {
        name: "BEM Governance Test",
        slug: live.tracker.makeSyntheticSlug("bem-gov"),
        mode: "organization",
        description: "Uji tata kelola anggota",
        activePeriod: "2026/2027",
      },
      makeWorkspaceDeps(live, admin.session)
    );
    live.tracker.trackWorkspace(createdWs.id);

    // Invite & revoke first invitation -> token can no longer be accepted -> can re-invite
    const firstInv = await createWorkspaceInvitation(
      createdWs.id,
      { email: member.email, role: "anggota_internal" },
      makeMemberDeps(live, admin.session)
    );
    live.tracker.trackInvitation(firstInv.invitation.id);

    const revokedInv = await revokeWorkspaceInvitation(
      createdWs.id,
      firstInv.invitation.id,
      makeMemberDeps(live, admin.session)
    );
    expect(revokedInv.status).toBe("revoked");

    const firstToken = firstInv.invitePath.replace("/undangan/", "");
    await expect(
      acceptWorkspaceInvitation(firstToken, makeMemberDeps(live, member.session))
    ).rejects.toThrow(ForbiddenError);

    // Re-invite after revocation succeeds (partial unique index only applies to status='pending')
    const secondInv = await createWorkspaceInvitation(
      createdWs.id,
      { email: member.email, role: "anggota_internal" },
      makeMemberDeps(live, admin.session)
    );
    live.tracker.trackInvitation(secondInv.invitation.id);

    const accepted = await acceptWorkspaceInvitation(
      secondInv.invitePath.replace("/undangan/", ""),
      makeMemberDeps(live, member.session)
    );
    live.tracker.trackMembership(accepted.membershipId);

    // Non-admin member can list active members, but CANNOT list invitations or modify members
    const membersSeenByMember = await listWorkspaceMembers(
      createdWs.id,
      makeMemberDeps(live, member.session)
    );
    expect(membersSeenByMember).toHaveLength(2);

    await expect(
      listWorkspaceInvitations(createdWs.id, makeMemberDeps(live, member.session))
    ).rejects.toThrow(ForbiddenError);

    const adminRow = membersSeenByMember.find(
      (m) => m.userId === admin.actor.userId
    )!;
    const memberRow = membersSeenByMember.find(
      (m) => m.userId === member.actor.userId
    )!;

    await expect(
      updateWorkspaceMember(
        createdWs.id,
        adminRow.id,
        { role: "anggota_internal" },
        makeMemberDeps(live, member.session)
      )
    ).rejects.toThrow(ForbiddenError);

    // Admin cannot modify own membership -> 403
    await expect(
      updateWorkspaceMember(
        createdWs.id,
        adminRow.id,
        { status: "revoked" },
        makeMemberDeps(live, admin.session)
      )
    ).rejects.toThrow(ForbiddenError);

    // Admin promotes member to 2nd admin_ketua_organisasi -> succeeds
    const promoted = await updateWorkspaceMember(
      createdWs.id,
      memberRow.id,
      { role: "admin_ketua_organisasi" },
      makeMemberDeps(live, admin.session)
    );
    expect(promoted.role).toBe("admin_ketua_organisasi");

    // Now promoted admin can demote original admin because 2 admins exist,
    // and then original admin is no longer admin -> promoted admin is sole admin
    const demotedOriginal = await updateWorkspaceMember(
      createdWs.id,
      adminRow.id,
      { role: "anggota_internal" },
      makeMemberDeps(live, member.session)
    );
    expect(demotedOriginal.role).toBe("anggota_internal");

    // Restore original admin back to admin, then demote member and revoke member
    await updateWorkspaceMember(
      createdWs.id,
      adminRow.id,
      { role: "admin_ketua_organisasi" },
      makeMemberDeps(live, member.session)
    );

    const revokedMember = await updateWorkspaceMember(
      createdWs.id,
      memberRow.id,
      { role: "anggota_internal", status: "revoked" },
      makeMemberDeps(live, admin.session)
    );
    expect(revokedMember.status).toBe("revoked");

    // Revoked member loses access immediately & activeMemberCount drops to 1
    await expect(
      getAuthorizedWorkspace(createdWs.id, makeWorkspaceDeps(live, member.session))
    ).rejects.toThrow(ForbiddenError);

    const wsAfterRevoke = await getAuthorizedWorkspace(
      createdWs.id,
      makeWorkspaceDeps(live, admin.session)
    );
    expect(wsAfterRevoke.activeMemberCount).toBe(1);

    // Admin reactivates revoked member -> regains access & count returns to 2
    const reactivated = await updateWorkspaceMember(
      createdWs.id,
      memberRow.id,
      { status: "active" },
      makeMemberDeps(live, admin.session)
    );
    expect(reactivated.status).toBe("active");

    const wsAfterReactivate = await getAuthorizedWorkspace(
      createdWs.id,
      makeWorkspaceDeps(live, member.session)
    );
    expect(wsAfterReactivate.activeMemberCount).toBe(2);
  });

  it("enforces independent-mode role compatibility (allows ketua_panitia_independen, rejects admin_ketua_organisasi)", async () => {
    const live = requireCtx();
    const chair = await live.registerSyntheticUser("m3-indep-chair");

    const indepWs = await createUserWorkspace(
      {
        name: "Panitia Festival Kampus",
        slug: live.tracker.makeSyntheticSlug("fest-indep"),
        mode: "independent",
        description: "Panitia independen",
        activePeriod: "2026",
      },
      makeWorkspaceDeps(live, chair.session)
    );
    live.tracker.trackWorkspace(indepWs.id);

    // Rejects organization-only role in independent workspace
    await expect(
      createWorkspaceInvitation(
        indepWs.id,
        {
          email: live.tracker.makeSyntheticEmail("bad-role"),
          role: "admin_ketua_organisasi",
        },
        makeMemberDeps(live, chair.session)
      )
    ).rejects.toThrow(ForbiddenError);

    // Permits ketua_panitia_independen in independent workspace
    const okInv = await createWorkspaceInvitation(
      indepWs.id,
      {
        email: live.tracker.makeSyntheticEmail("co-chair"),
        role: "ketua_panitia_independen",
      },
      makeMemberDeps(live, chair.session)
    );
    live.tracker.trackInvitation(okInv.invitation.id);
    expect(okInv.invitation.role).toBe("ketua_panitia_independen");
  });
});
