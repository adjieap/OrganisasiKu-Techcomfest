import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ServerSessionResult } from "@/lib/auth/session";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import {
  archiveAuthorizedActivity,
  createWorkspaceActivity,
  getAuthorizedActivity,
  listWorkspaceActivities,
  type ActivityServiceDeps,
} from "@/server/services/activity.service";
import {
  createActivityDocument,
  deleteActivityDocument,
  listActivityDocuments,
  listWorkspaceDocuments,
  updateActivityDocument,
  type DocumentServiceDeps,
} from "@/server/services/document.service";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  type MemberServiceDeps,
} from "@/server/services/member.service";
import {
  createUserWorkspace,
  type WorkspaceServiceDeps,
} from "@/server/services/workspace.service";
import {
  createLiveIntegrationContext,
  type LiveIntegrationContext,
} from "./harness";

describe("Live Neon Integration — Cloud Document & Role Visibility (Milestone 5)", () => {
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

  function makeDeps(
    live: LiveIntegrationContext,
    session: ServerSessionResult
  ): WorkspaceServiceDeps &
    ActivityServiceDeps &
    DocumentServiceDeps &
    MemberServiceDeps {
    return {
      requireSession: async () => session,
      getOptionalSession: async () => session,
      getDatabase: () => live.db,
    };
  }

  it("persists Cloud Document metadata/links, supports workspace search/filters, partial PATCH, delete, and rejects unsafe URLs", async () => {
    const live = requireCtx();
    const admin = await live.registerSyntheticUser("m5-doc-admin");
    const deps = makeDeps(live, admin.session);

    const ws = await createUserWorkspace(
      {
        name: "HMIF Cloud Document M5",
        slug: live.tracker.makeSyntheticSlug("hmif-m5"),
        mode: "organization",
        description: "Uji Cloud Document",
        activePeriod: "2026/2027",
      },
      deps
    );
    live.tracker.trackWorkspace(ws.id);

    const act1 = await createWorkspaceActivity(
      ws.id,
      {
        title: "INFEST 2026 Cloud Doc",
        chairName: "Raka Pratama",
        startDate: "2026-10-12",
        endDate: "2026-10-18",
        status: "active",
        period: "2026/2027",
      },
      deps
    );
    live.tracker.trackActivity(act1.id);

    const act2 = await createWorkspaceActivity(
      ws.id,
      {
        title: "LKMM-TD Cloud Doc",
        chairName: "Dinda Safira",
        startDate: "2026-11-01",
        endDate: "2026-11-03",
        status: "planned",
        period: "2026/2027",
      },
      deps
    );
    live.tracker.trackActivity(act2.id);

    // Reject unsafe URL scheme
    await expect(
      createActivityDocument(
        ws.id,
        act1.id,
        {
          title: "Tautan Berbahaya",
          category: "proposal",
          externalUrl: "javascript:alert(1)",
        },
        deps
      )
    ).rejects.toThrow(ValidationError);

    // Create documents across two activities
    const docProposal = await createActivityDocument(
      ws.id,
      act1.id,
      {
        title: "Proposal INFEST 2026 Final",
        category: "proposal",
        externalUrl: "https://docs.google.com/document/d/infest-proposal-2026",
        visibility: "internal_only",
        notes: "Disetujui Dekanat",
      },
      deps
    );
    live.tracker.trackDocument(docProposal.id);
    expect(docProposal.canEdit).toBe(true);
    expect(docProposal.canDelete).toBe(true);
    expect(docProposal.activityTitle).toBe("INFEST 2026 Cloud Doc");

    const docNotulen = await createActivityDocument(
      ws.id,
      act2.id,
      {
        title: "Notulen Pleno 1 LKMM-TD",
        category: "notulen",
        externalUrl: "https://notion.so/notulen-pleno-1",
        visibility: "all_committee",
        notes: "Hasil rapat koordinasi",
      },
      deps
    );
    live.tracker.trackDocument(docNotulen.id);

    // Workspace-wide filters: category, activityId, search query
    const allDocs = await listWorkspaceDocuments(ws.id, {}, deps);
    expect(allDocs).toHaveLength(2);

    const onlyProposal = await listWorkspaceDocuments(
      ws.id,
      { category: "proposal" },
      deps
    );
    expect(onlyProposal).toHaveLength(1);
    expect(onlyProposal[0]?.id).toBe(docProposal.id);

    const onlyAct2 = await listWorkspaceDocuments(
      ws.id,
      { activityId: act2.id },
      deps
    );
    expect(onlyAct2).toHaveLength(1);
    expect(onlyAct2[0]?.id).toBe(docNotulen.id);

    const searchMatch = await listWorkspaceDocuments(
      ws.id,
      { q: "Dekanat" },
      deps
    );
    expect(searchMatch).toHaveLength(1);
    expect(searchMatch[0]?.id).toBe(docProposal.id);

    // Partial PATCH preserves untouched notes, URL, category
    const patched = await updateActivityDocument(
      ws.id,
      act1.id,
      docProposal.id,
      { title: "Proposal INFEST 2026 Revisi Final" },
      deps
    );
    expect(patched.title).toBe("Proposal INFEST 2026 Revisi Final");
    expect(patched.notes).toBe("Disetujui Dekanat");
    expect(patched.visibility).toBe("internal_only");
    expect(patched.externalUrl).toBe(
      "https://docs.google.com/document/d/infest-proposal-2026"
    );

    // Cross-activity delete rejected with 404
    await expect(
      deleteActivityDocument(ws.id, act1.id, docNotulen.id, deps)
    ).rejects.toThrow(NotFoundError);

    // Delete valid document succeeds
    const deleted = await deleteActivityDocument(
      ws.id,
      act2.id,
      docNotulen.id,
      deps
    );
    expect(deleted.deletedId).toBe(docNotulen.id);

    const afterDelete = await listWorkspaceDocuments(ws.id, {}, deps);
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0]?.id).toBe(docProposal.id);
  });

  it("enforces SQL role-based visibility (blocks admin_only records & counts from anggota_internal) and immutable archive lock", async () => {
    const live = requireCtx();
    const admin = await live.registerSyntheticUser("m5-rbac-admin");
    const member = await live.registerSyntheticUser("m5-rbac-member");
    const adminDeps = makeDeps(live, admin.session);
    const memberDeps = makeDeps(live, member.session);

    const ws = await createUserWorkspace(
      {
        name: "BEM Visibility & Archive M5",
        slug: live.tracker.makeSyntheticSlug("bem-m5"),
        mode: "organization",
        description: "Uji visibilitas peran & kunci arsip",
        activePeriod: "2026/2027",
      },
      adminDeps
    );
    live.tracker.trackWorkspace(ws.id);

    const inv = await createWorkspaceInvitation(
      ws.id,
      { email: member.email, role: "anggota_internal" },
      adminDeps
    );
    live.tracker.trackInvitation(inv.invitation.id);

    const accepted = await acceptWorkspaceInvitation(
      inv.invitePath.replace("/undangan/", ""),
      memberDeps
    );
    live.tracker.trackMembership(accepted.membershipId);

    const act = await createWorkspaceActivity(
      ws.id,
      {
        title: "Raker Pengurus M5",
        chairName: "Bagas Mahendra",
        startDate: "2026-09-10",
        endDate: "2026-09-12",
        status: "active",
      },
      adminDeps
    );
    live.tracker.trackActivity(act.id);

    // Admin creates 3 docs: 1 all_committee, 1 internal_only, 1 admin_only
    const docAll = await createActivityDocument(
      ws.id,
      act.id,
      {
        title: "Notulen Raker Umum",
        category: "notulen",
        externalUrl: "https://docs.google.com/document/d/raker-umum",
        visibility: "all_committee",
      },
      adminDeps
    );
    live.tracker.trackDocument(docAll.id);

    const docInternal = await createActivityDocument(
      ws.id,
      act.id,
      {
        title: "Surat Peminjaman Aula",
        category: "surat",
        externalUrl: "https://drive.google.com/file/d/surat-aula",
        visibility: "internal_only",
      },
      adminDeps
    );
    live.tracker.trackDocument(docInternal.id);

    const docAdminOnly = await createActivityDocument(
      ws.id,
      act.id,
      {
        title: "Rekap Nota Keuangan Sensitif (Rahasia Inti)",
        category: "lpj",
        externalUrl: "https://drive.google.com/file/d/rekap-nota-inti",
        visibility: "admin_only",
        notes: "Khusus Bendahara & Ketua",
      },
      adminDeps
    );
    live.tracker.trackDocument(docAdminOnly.id);

    // Admin sees all 3 docs and documentCount === 3
    const adminWsDocs = await listWorkspaceDocuments(ws.id, {}, adminDeps);
    expect(adminWsDocs).toHaveLength(3);
    const adminActSummary = await getAuthorizedActivity(ws.id, act.id, adminDeps);
    expect(adminActSummary.documentCount).toBe(3);

    // Anggota Internal sees ONLY all_committee & internal_only (2 docs) — zero admin_only leaks!
    const memberWsDocs = await listWorkspaceDocuments(ws.id, {}, memberDeps);
    expect(memberWsDocs).toHaveLength(2);
    expect(memberWsDocs.some((d) => d.visibility === "admin_only")).toBe(false);
    expect(memberWsDocs.every((d) => !d.canEdit && !d.canDelete)).toBe(true);

    const memberActDocs = await listActivityDocuments(ws.id, act.id, memberDeps);
    expect(memberActDocs).toHaveLength(2);
    expect(memberActDocs.some((d) => d.id === docAdminOnly.id)).toBe(false);

    // Even searching by admin_only title/notes returns 0 rows for anggota_internal
    const memberSearchLeak = await listWorkspaceDocuments(
      ws.id,
      { q: "Rahasia Inti" },
      memberDeps
    );
    expect(memberSearchLeak).toHaveLength(0);

    // Activity documentCount is ALSO visibility-filtered (2, NOT 3!) for anggota_internal
    const memberActDetail = await getAuthorizedActivity(ws.id, act.id, memberDeps);
    expect(memberActDetail.documentCount).toBe(2);
    const memberActList = await listWorkspaceActivities(ws.id, {}, memberDeps);
    expect(memberActList.find((a) => a.id === act.id)?.documentCount).toBe(2);

    // Anggota Internal CANNOT mutate documents
    await expect(
      createActivityDocument(
        ws.id,
        act.id,
        {
          title: "Dokumen Ilegal",
          category: "surat",
          externalUrl: "https://drive.google.com/file/d/ilegal",
        },
        memberDeps
      )
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateActivityDocument(
        ws.id,
        act.id,
        docAll.id,
        { title: "Ubah Ilegal" },
        memberDeps
      )
    ).rejects.toThrow(ForbiddenError);

    await expect(
      deleteActivityDocument(ws.id, act.id, docAll.id, memberDeps)
    ).rejects.toThrow(ForbiddenError);

    // Archive activity -> permanently locks document mutations even for Admin!
    await archiveAuthorizedActivity(ws.id, act.id, adminDeps);

    await expect(
      createActivityDocument(
        ws.id,
        act.id,
        {
          title: "Dokumen Pasca Arsip",
          category: "lpj",
          externalUrl: "https://drive.google.com/file/d/pasca-arsip",
        },
        adminDeps
      )
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateActivityDocument(
        ws.id,
        act.id,
        docAll.id,
        { title: "Edit Pasca Arsip" },
        adminDeps
      )
    ).rejects.toThrow(ForbiddenError);

    await expect(
      deleteActivityDocument(ws.id, act.id, docAll.id, adminDeps)
    ).rejects.toThrow(ForbiddenError);

    // Documents remain 100% readable in archived read-only mode
    const archivedDocs = await listActivityDocuments(ws.id, act.id, adminDeps);
    expect(archivedDocs).toHaveLength(3);
    expect(archivedDocs.every((d) => d.isActivityArchived)).toBe(true);
    expect(archivedDocs.every((d) => !d.canEdit && !d.canDelete)).toBe(true);
  });
});
