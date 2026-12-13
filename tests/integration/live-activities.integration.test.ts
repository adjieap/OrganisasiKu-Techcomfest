import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import * as activityArchiveRoute from "@/app/api/workspaces/[workspaceId]/activities/[activityId]/archive/route";
import * as activityDetailRoute from "@/app/api/workspaces/[workspaceId]/activities/[activityId]/route";
import * as activityCollectionRoute from "@/app/api/workspaces/[workspaceId]/activities/route";
import type { ServerSessionResult } from "@/lib/auth/session";
import { activity as activityTable } from "@/lib/db/activity-schema";
import {
  account as accountTable,
  session as sessionTable,
  user as userTable,
} from "@/lib/db/auth-schema";
import {
  workspace as workspaceTable,
  workspaceMember as workspaceMemberTable,
} from "@/lib/db/workspace-schema";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import { authorizeActivityWrite } from "@/server/policies/activity-auth";
import {
  archiveActivityByAuthorizedContext,
  updateActivityByAuthorizedContext,
} from "@/server/repositories/activity.repository";
import {
  archiveAuthorizedActivity,
  createWorkspaceActivity,
  getAuthorizedActivity,
  listWorkspaceActivities,
  updateAuthorizedActivity,
  type ActivityServiceDeps,
} from "@/server/services/activity.service";
import {
  createUserWorkspace,
  type WorkspaceServiceDeps,
} from "@/server/services/workspace.service";
import type {
  MembershipStatus,
  WorkspaceMode,
  WorkspaceRole,
} from "@/types/domain";
import {
  createLiveIntegrationContext,
  type LiveIntegrationContext,
} from "./harness";

/**
 * Live Neon PostgreSQL Integration Suite — Activity Management (Milestone 2).
 *
 * Execution requirements:
 * - Run ONLY via `RUN_LIVE_DB_TESTS=1 npm run test:integration` after migration
 *   `drizzle/0002_medical_raider.sql` has been explicitly approved and applied.
 * - Connects strictly to pooled runtime `DATABASE_URL` targeting `neondb`.
 * - Every test is self-contained with synthetic `@example.invalid` users and
 *   `it-<runId>-...` slugs. Every created record ID is tracked immediately
 *   before risky assertions or inserts, and cleaned up in `afterEach` in strict
 *   FK-safe order (`activity` -> `workspace_member` -> `workspace` -> `user`).
 */
describe("Live Neon Integration — Activity Management", () => {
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

  function makeActivityDeps(
    live: LiveIntegrationContext,
    session: ServerSessionResult
  ): ActivityServiceDeps {
    return {
      requireSession: async () => session,
      getDatabase: () => live.db,
    };
  }

  function extractPgErrorCode(error: unknown): string | undefined {
    let current: unknown = error;
    for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
      if (
        "code" in current &&
        typeof (current as { code?: unknown }).code === "string"
      ) {
        return (current as { code: string }).code;
      }
      current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
    }
    return undefined;
  }

  async function createTrackedWorkspace(
    live: LiveIntegrationContext,
    session: ServerSessionResult,
    params: {
      name: string;
      slugLabel: string;
      mode: WorkspaceMode;
      description?: string;
      activePeriod?: string;
    }
  ) {
    const slug = live.tracker.makeSyntheticSlug(params.slugLabel);
    const created = await createUserWorkspace(
      {
        name: params.name,
        slug,
        mode: params.mode,
        description: params.description ?? "",
        activePeriod: params.activePeriod ?? "2026/2027",
      },
      makeWorkspaceDeps(live, session)
    );
    live.tracker.trackWorkspace(created.id);
    return created;
  }

  async function addTrackedMembership(
    live: LiveIntegrationContext,
    params: {
      workspaceId: string;
      userId: string;
      role: WorkspaceRole;
      status: MembershipStatus;
      invitedByUserId: string;
    }
  ): Promise<string> {
    const membershipId = live.tracker.trackMembership(randomUUID());
    await live.db.insert(workspaceMemberTable).values({
      id: membershipId,
      workspaceId: params.workspaceId,
      userId: params.userId,
      role: params.role,
      status: params.status,
      invitedByUserId: params.invitedByUserId,
    });
    return membershipId;
  }

  async function createTrackedActivity(
    live: LiveIntegrationContext,
    session: ServerSessionResult,
    workspaceId: string,
    overrides: Partial<{
      title: string;
      chairName: string;
      startDate: string;
      endDate: string;
      status: "planned" | "active" | "completed";
      description: string;
      period: string | null;
      location: string | null;
    }> = {}
  ) {
    const created = await createWorkspaceActivity(
      workspaceId,
      {
        title: overrides.title ?? "LKMM Dasar 2026",
        chairName: overrides.chairName ?? "Dimas Pratama",
        startDate: overrides.startDate ?? "2026-08-10",
        endDate: overrides.endDate ?? "2026-08-12",
        status: overrides.status ?? "planned",
        description:
          overrides.description ?? "Pelatihan kepemimpinan mahasiswa baru.",
        period: overrides.period !== undefined ? overrides.period : "2026/2027",
        location:
          overrides.location !== undefined
            ? overrides.location
            : "Auditorium FSM UNDIP",
      },
      makeActivityDeps(live, session)
    );
    // M-1: Track created activity immediately before any assertions.
    live.tracker.trackActivity(created.id);
    return created;
  }

  // =========================================================================
  // Group A: Creation, validation, DB constraints, listing, detail & updates
  // =========================================================================
  describe("A. Activity creation, validation, DB constraints, listing, detail, and updates", () => {
    it("1. allows authorized organization and independent administrators to create persisted activities", async () => {
      const live = requireCtx();
      const orgAdmin = await live.registerSyntheticUser("act-org-admin");
      const indepChair = await live.registerSyntheticUser("act-indep-chair");

      const orgWs = await createTrackedWorkspace(live, orgAdmin.session, {
        name: "HMIF Live Activity Org",
        slugLabel: "act-org",
        mode: "organization",
      });
      const indepWs = await createTrackedWorkspace(live, indepChair.session, {
        name: "Panitia Dies Natalis Live",
        slugLabel: "act-indep",
        mode: "independent",
      });

      const orgActivity = await createTrackedActivity(
        live,
        orgAdmin.session,
        orgWs.id,
        {
          title: "Seminar Nasional Informatika",
          chairName: "Nadia Kusuma",
          startDate: "2026-09-01",
          endDate: "2026-09-02",
          status: "planned",
          period: "2026/2027",
          location: "Gedung Prof. Soedarto",
        }
      );

      expect(orgActivity.workspaceId).toBe(orgWs.id);
      expect(orgActivity.status).toBe("planned");
      expect(orgActivity.isArchived).toBe(false);
      expect(orgActivity.archivedAt).toBeNull();
      expect(orgActivity.archivedByUserId).toBeNull();
      expect(orgActivity.canEdit).toBe(true);
      expect(orgActivity.canArchive).toBe(true);
      expect(orgActivity.createdByUserId).toBe(orgAdmin.actor.userId);
      expect(orgActivity.creatorName).toBe(orgAdmin.actor.name);

      const indepActivity = await createTrackedActivity(
        live,
        indepChair.session,
        indepWs.id,
        {
          title: "Konser Malam Puncak",
          chairName: "Raka Pratama",
          startDate: "2026-10-15",
          endDate: "2026-10-15", // Single-day event (endDate === startDate)
          status: "active",
          period: null,
          location: null,
        }
      );

      expect(indepActivity.workspaceId).toBe(indepWs.id);
      expect(indepActivity.period).toBeNull();
      expect(indepActivity.location).toBeNull();
      expect(indepActivity.canEdit).toBe(true);
      expect(indepActivity.canArchive).toBe(true);

      const persistedRows = await live.db
        .select()
        .from(activityTable)
        .where(eq(activityTable.id, orgActivity.id));
      expect(persistedRows).toHaveLength(1);
      expect(persistedRows[0]?.title).toBe("Seminar Nasional Informatika");
      expect(persistedRows[0]?.chairName).toBe("Nadia Kusuma");
      expect(persistedRows[0]?.startDate).toBe("2026-09-01");
      expect(persistedRows[0]?.endDate).toBe("2026-09-02");
    });

    it("2. enforces required fields at service boundary and PostgreSQL CHECK constraints", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("act-req-admin");
      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Required Fields Workspace",
        slugLabel: "act-req",
        mode: "organization",
      });
      const deps = makeActivityDeps(live, admin.session);

      // Service validation rejects missing/blank required fields and forged extra keys
      await expect(
        createWorkspaceActivity(
          ws.id,
          {
            title: "   ",
            chairName: "Ketua Valid",
            startDate: "2026-08-10",
            endDate: "2026-08-12",
          },
          deps
        )
      ).rejects.toThrow(ValidationError);

      await expect(
        createWorkspaceActivity(
          ws.id,
          {
            title: "Kegiatan Valid",
            chairName: "",
            startDate: "2026-08-10",
            endDate: "2026-08-12",
          },
          deps
        )
      ).rejects.toThrow(ValidationError);

      await expect(
        createWorkspaceActivity(
          ws.id,
          {
            title: "Kegiatan Forged",
            chairName: "Ketua Valid",
            startDate: "2026-08-10",
            endDate: "2026-08-12",
            workspaceId: "ws-forged",
          },
          deps
        )
      ).rejects.toThrow(ValidationError);

      // Database-level `activity_required_text_check` rejects blank title / chair_name (PG 23514)
      const blankTitleId = live.tracker.trackActivity(randomUUID());
      let blankTitleErr: unknown;
      try {
        await live.db.insert(activityTable).values({
          id: blankTitleId,
          workspaceId: ws.id,
          title: "   ",
          description: "",
          chairName: "Ketua Valid",
          status: "planned",
          startDate: "2026-08-10",
          endDate: "2026-08-12",
          createdByUserId: admin.actor.userId,
        });
      } catch (err) {
        blankTitleErr = err;
      }
      expect(blankTitleErr).toBeDefined();
      expect(extractPgErrorCode(blankTitleErr)).toBe("23514");

      const blankChairId = live.tracker.trackActivity(randomUUID());
      let blankChairErr: unknown;
      try {
        await live.db.insert(activityTable).values({
          id: blankChairId,
          workspaceId: ws.id,
          title: "Judul Valid",
          description: "",
          chairName: "   ",
          status: "planned",
          startDate: "2026-08-10",
          endDate: "2026-08-12",
          createdByUserId: admin.actor.userId,
        });
      } catch (err) {
        blankChairErr = err;
      }
      expect(blankChairErr).toBeDefined();
      expect(extractPgErrorCode(blankChairErr)).toBe("23514");
    });

    it("3. rejects invalid calendar dates and inverted date ranges at service and PostgreSQL layers", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("act-date-admin");
      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Date Validation Workspace",
        slugLabel: "act-date",
        mode: "organization",
      });
      const deps = makeActivityDeps(live, admin.session);

      // Non-existent Gregorian dates rejected by service
      await expect(
        createWorkspaceActivity(
          ws.id,
          {
            title: "Tanggal Kabisat Tidak Valid",
            chairName: "Ketua Valid",
            startDate: "2026-02-29",
            endDate: "2026-03-01",
          },
          deps
        )
      ).rejects.toThrow(ValidationError);

      await expect(
        createWorkspaceActivity(
          ws.id,
          {
            title: "Tanggal April Tidak Valid",
            chairName: "Ketua Valid",
            startDate: "2026-04-30",
            endDate: "2026-04-31",
          },
          deps
        )
      ).rejects.toThrow(ValidationError);

      // End date before start date rejected by service
      await expect(
        createWorkspaceActivity(
          ws.id,
          {
            title: "Rentang Tanggal Terbalik",
            chairName: "Ketua Valid",
            startDate: "2026-08-20",
            endDate: "2026-08-10",
          },
          deps
        )
      ).rejects.toThrow(ValidationError);

      // Database-level `activity_date_range_check` rejects end_date < start_date (PG 23514)
      const badRangeId = live.tracker.trackActivity(randomUUID());
      let rangeErr: unknown;
      try {
        await live.db.insert(activityTable).values({
          id: badRangeId,
          workspaceId: ws.id,
          title: "Direct DB Inverted Range",
          description: "",
          chairName: "Ketua Valid",
          status: "planned",
          startDate: "2026-08-20",
          endDate: "2026-08-10",
          createdByUserId: admin.actor.userId,
        });
      } catch (err) {
        rangeErr = err;
      }
      expect(rangeErr).toBeDefined();
      expect(extractPgErrorCode(rangeErr)).toBe("23514");

      // PostgreSQL native `date` column rejects impossible date string (PG 22008 datetime_field_overflow)
      const badDateId = live.tracker.trackActivity(randomUUID());
      let pgDateErr: unknown;
      try {
        await live.db.execute(
          sql`INSERT INTO "activity" ("id", "workspace_id", "title", "description", "chair_name", "status", "start_date", "end_date", "created_by_user_id")
              VALUES (${badDateId}, ${ws.id}, 'Direct Bad Date', '', 'Ketua', 'planned', '2026-02-29'::date, '2026-03-01'::date, ${admin.actor.userId})`
        );
      } catch (err) {
        pgDateErr = err;
      }
      expect(pgDateErr).toBeDefined();
      expect(["22007", "22008"]).toContain(extractPgErrorCode(pgDateErr));
    });

    it("4. supports multiple activities within a single organization or independent workspace", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("act-multi-admin");
      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Multi-Activity Workspace",
        slugLabel: "act-multi",
        mode: "organization",
      });

      const act1 = await createTrackedActivity(live, admin.session, ws.id, {
        title: "Rapat Kerja Tahunan",
        chairName: "Ketua Satu",
        startDate: "2026-07-01",
        endDate: "2026-07-02",
        status: "completed",
      });
      const act2 = await createTrackedActivity(live, admin.session, ws.id, {
        title: "LKMM Dasar 2026",
        chairName: "Ketua Dua",
        startDate: "2026-08-10",
        endDate: "2026-08-12",
        status: "active",
      });
      const act3 = await createTrackedActivity(live, admin.session, ws.id, {
        title: "Musyawarah Mahasiswa",
        chairName: "Ketua Tiga",
        startDate: "2026-11-20",
        endDate: "2026-11-22",
        status: "planned",
      });

      const list = await listWorkspaceActivities(
        ws.id,
        {},
        makeActivityDeps(live, admin.session)
      );
      expect(list).toHaveLength(3);
      expect(list.map((a) => a.id)).toEqual(
        expect.arrayContaining([act1.id, act2.id, act3.id])
      );
    });

    it("5. lists workspace activities with status, period, and escaped ILIKE text filters without leaking other workspaces", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("act-filter-admin");
      const wsA = await createTrackedWorkspace(live, admin.session, {
        name: "Filter Workspace A",
        slugLabel: "act-flt-a",
        mode: "organization",
      });
      const wsB = await createTrackedWorkspace(live, admin.session, {
        name: "Filter Workspace B",
        slugLabel: "act-flt-b",
        mode: "organization",
      });
      const deps = makeActivityDeps(live, admin.session);

      const a1 = await createTrackedActivity(live, admin.session, wsA.id, {
        title: "Workshop 100% Praktik",
        chairName: "Siti Aminah",
        status: "active",
        period: "2026/2027",
        location: "Lab_Komputer_1",
      });
      const a2 = await createTrackedActivity(live, admin.session, wsA.id, {
        title: "Bakti Sosial Desa",
        chairName: "Budi Santoso",
        status: "planned",
        period: "2025/2026",
        location: "Desa Tembalang",
      });
      await createTrackedActivity(live, admin.session, wsB.id, {
        title: "Workshop 100% Praktik Workspace Lain",
        chairName: "Siti Aminah",
        status: "active",
        period: "2026/2027",
      });

      const allWsA = await listWorkspaceActivities(wsA.id, {}, deps);
      expect(allWsA).toHaveLength(2);
      expect(allWsA.every((item) => item.workspaceId === wsA.id)).toBe(true);
      expect(
        new Date(allWsA[0]!.createdAt).getTime()
      ).toBeGreaterThanOrEqual(new Date(allWsA[1]!.createdAt).getTime());

      const byStatus = await listWorkspaceActivities(
        wsA.id,
        { status: "active" },
        deps
      );
      expect(byStatus.map((a) => a.id)).toEqual([a1.id]);

      const byPeriod = await listWorkspaceActivities(
        wsA.id,
        { period: "2025/2026" },
        deps
      );
      expect(byPeriod.map((a) => a.id)).toEqual([a2.id]);

      // Escaped `%` and `_` must match literally rather than acting as SQL wildcards
      const byPercentLiteral = await listWorkspaceActivities(
        wsA.id,
        { q: "100%" },
        deps
      );
      expect(byPercentLiteral.map((a) => a.id)).toEqual([a1.id]);

      const byUnderscoreLiteral = await listWorkspaceActivities(
        wsA.id,
        { q: "Lab_Komputer" },
        deps
      );
      expect(byUnderscoreLiteral.map((a) => a.id)).toEqual([a1.id]);

      const wildcardProbe = await listWorkspaceActivities(
        wsA.id,
        { q: "%" },
        deps
      );
      expect(wildcardProbe.map((a) => a.id)).toEqual([a1.id]);
    });

    it("6. retrieves single activity detail accurately with creator metadata", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("act-detail-admin");
      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Detail Workspace",
        slugLabel: "act-detail",
        mode: "organization",
      });

      const created = await createTrackedActivity(live, admin.session, ws.id, {
        title: "Hackathon Kampus 2026",
        chairName: "Bagas Putra",
        description: "Kompetisi pemrograman 24 jam.",
        period: "2026/2027",
        location: "Student Center",
        startDate: "2026-10-01",
        endDate: "2026-10-02",
        status: "active",
      });

      const detail = await getAuthorizedActivity(
        ws.id,
        created.id,
        makeActivityDeps(live, admin.session)
      );

      expect(detail.id).toBe(created.id);
      expect(detail.workspaceId).toBe(ws.id);
      expect(detail.title).toBe("Hackathon Kampus 2026");
      expect(detail.chairName).toBe("Bagas Putra");
      expect(detail.description).toBe("Kompetisi pemrograman 24 jam.");
      expect(detail.period).toBe("2026/2027");
      expect(detail.location).toBe("Student Center");
      expect(detail.status).toBe("active");
      expect(detail.creatorName).toBe(admin.actor.name);
      expect(detail.canEdit).toBe(true);
      expect(detail.canArchive).toBe(true);
    });

    it("7. persists activity updates and enforces in-transaction admin membership re-check (TOCTOU)", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("act-upd-admin");
      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Update Workspace",
        slugLabel: "act-upd",
        mode: "organization",
      });
      const deps = makeActivityDeps(live, admin.session);

      const created = await createTrackedActivity(live, admin.session, ws.id, {
        title: "Judul Awal Kegiatan",
        chairName: "Ketua Awal",
        status: "planned",
        startDate: "2026-08-10",
        endDate: "2026-08-12",
      });

      const updated = await updateAuthorizedActivity(
        ws.id,
        created.id,
        {
          title: "Judul Diperbarui Kegiatan",
          chairName: "Ketua Baru",
          description: "Deskripsi setelah revisi.",
          period: "2027/2028",
          location: "Gedung Dekanat",
          status: "completed",
          startDate: "2026-08-11",
          endDate: "2026-08-15",
        },
        deps
      );

      expect(updated.title).toBe("Judul Diperbarui Kegiatan");
      expect(updated.chairName).toBe("Ketua Baru");
      expect(updated.status).toBe("completed");
      expect(updated.period).toBe("2027/2028");
      expect(updated.location).toBe("Gedung Dekanat");
      expect(updated.startDate).toBe("2026-08-11");
      expect(updated.endDate).toBe("2026-08-15");

      const refetched = await getAuthorizedActivity(ws.id, created.id, deps);
      expect(refetched.title).toBe("Judul Diperbarui Kegiatan");
      expect(refetched.status).toBe("completed");
      expect(
        new Date(refetched.updatedAt).getTime()
      ).toBeGreaterThanOrEqual(new Date(created.createdAt).getTime());

      // TOCTOU: obtain writable context, then revoke admin membership in PostgreSQL before tx executes
      const preRevokeCtx = await authorizeActivityWrite(ws.id, created.id, deps);
      await live.db
        .update(workspaceMemberTable)
        .set({ status: "revoked" })
        .where(
          and(
            eq(workspaceMemberTable.workspaceId, ws.id),
            eq(workspaceMemberTable.userId, admin.actor.userId)
          )
        );

      await expect(
        updateActivityByAuthorizedContext(preRevokeCtx, {
          title: "Should Be Rejected After Revocation",
          chairName: "Ketua Baru",
          description: "",
          period: "2027/2028",
          location: "Gedung Dekanat",
          status: "active",
          startDate: "2026-08-11",
          endDate: "2026-08-15",
        })
      ).rejects.toThrow(ForbiddenError);

      const [stillUnchanged] = await live.db
        .select({ title: activityTable.title })
        .from(activityTable)
        .where(eq(activityTable.id, created.id));
      expect(stillUnchanged?.title).toBe("Judul Diperbarui Kegiatan");
    });
  });

  // =========================================================================
  // Group B: Role semantics, internal member read-only & cross-workspace isolation
  // =========================================================================
  describe("B. Role-based authorization and cross-workspace isolation", () => {
    it("8-11. allows active organization anggota_internal to read activities while denying create, update, and archive", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("act-rbac-admin");
      const member = await live.registerSyntheticUser("act-rbac-member");

      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Org RBAC Workspace",
        slugLabel: "act-rbac",
        mode: "organization",
      });

      await addTrackedMembership(live, {
        workspaceId: ws.id,
        userId: member.actor.userId,
        role: "anggota_internal",
        status: "active",
        invitedByUserId: admin.actor.userId,
      });

      const created = await createTrackedActivity(live, admin.session, ws.id, {
        title: "Kegiatan Internal Read-Only",
        chairName: "Ketua Panitia",
        status: "active",
      });

      const memberDeps = makeActivityDeps(live, member.session);

      // 8. Internal member CAN read list and detail (with canEdit/canArchive === false)
      const memberList = await listWorkspaceActivities(ws.id, {}, memberDeps);
      expect(memberList).toHaveLength(1);
      expect(memberList[0]?.id).toBe(created.id);
      expect(memberList[0]?.canEdit).toBe(false);
      expect(memberList[0]?.canArchive).toBe(false);

      const memberDetail = await getAuthorizedActivity(
        ws.id,
        created.id,
        memberDeps
      );
      expect(memberDetail.id).toBe(created.id);
      expect(memberDetail.canEdit).toBe(false);
      expect(memberDetail.canArchive).toBe(false);

      // 9. Internal member CANNOT create
      await expect(
        createWorkspaceActivity(
          ws.id,
          {
            title: "Unauthorized Member Activity",
            chairName: "Anggota",
            startDate: "2026-08-10",
            endDate: "2026-08-12",
          },
          memberDeps
        )
      ).rejects.toThrow(ForbiddenError);

      // 10. Internal member CANNOT update
      await expect(
        updateAuthorizedActivity(
          ws.id,
          created.id,
          {
            title: "Unauthorized Edit Attempt",
            chairName: "Anggota",
            startDate: "2026-08-10",
            endDate: "2026-08-12",
            status: "completed",
          },
          memberDeps
        )
      ).rejects.toThrow(ForbiddenError);

      // 11. Internal member CANNOT archive
      await expect(
        archiveAuthorizedActivity(ws.id, created.id, memberDeps)
      ).rejects.toThrow(ForbiddenError);

      // Confirm DB state remained completely intact
      const [dbRow] = await live.db
        .select()
        .from(activityTable)
        .where(eq(activityTable.id, created.id));
      expect(dbRow?.title).toBe("Kegiatan Internal Read-Only");
      expect(dbRow?.status).toBe("active");
      expect(dbRow?.archivedAt).toBeNull();
    });

    it("12. denies cross-workspace access, non-admin independent workspace reads, and inactive/revoked memberships", async () => {
      const live = requireCtx();
      const adminA = await live.registerSyntheticUser("act-iso-admin-a");
      const outsiderB = await live.registerSyntheticUser("act-iso-outsider-b");
      const indepChair = await live.registerSyntheticUser("act-iso-indep");
      const nonAdminIndep = await live.registerSyntheticUser("act-iso-nonadm");
      const inactiveUser = await live.registerSyntheticUser("act-iso-inact");
      const revokedUser = await live.registerSyntheticUser("act-iso-rev");

      const wsA = await createTrackedWorkspace(live, adminA.session, {
        name: "Tenant A Org",
        slugLabel: "act-iso-a",
        mode: "organization",
      });
      await createTrackedWorkspace(live, outsiderB.session, {
        name: "Tenant B Org",
        slugLabel: "act-iso-b",
        mode: "organization",
      });
      const indepWs = await createTrackedWorkspace(live, indepChair.session, {
        name: "Independent Isolated Ws",
        slugLabel: "act-iso-ind",
        mode: "independent",
      });

      const actA = await createTrackedActivity(live, adminA.session, wsA.id, {
        title: "Rahasia Tenant A",
      });
      const actIndep = await createTrackedActivity(
        live,
        indepChair.session,
        indepWs.id,
        { title: "Kegiatan Panitia Independen" }
      );

      await addTrackedMembership(live, {
        workspaceId: indepWs.id,
        userId: nonAdminIndep.actor.userId,
        role: "anggota_internal",
        status: "active",
        invitedByUserId: indepChair.actor.userId,
      });
      await addTrackedMembership(live, {
        workspaceId: wsA.id,
        userId: inactiveUser.actor.userId,
        role: "anggota_internal",
        status: "inactive",
        invitedByUserId: adminA.actor.userId,
      });
      await addTrackedMembership(live, {
        workspaceId: wsA.id,
        userId: revokedUser.actor.userId,
        role: "admin_ketua_organisasi",
        status: "revoked",
        invitedByUserId: adminA.actor.userId,
      });

      // Outsider from Tenant B denied all operations on Tenant A
      const outsiderDeps = makeActivityDeps(live, outsiderB.session);
      await expect(listWorkspaceActivities(wsA.id, {}, outsiderDeps)).rejects.toThrow(
        ForbiddenError
      );
      await expect(
        getAuthorizedActivity(wsA.id, actA.id, outsiderDeps)
      ).rejects.toThrow(ForbiddenError);
      await expect(
        createWorkspaceActivity(
          wsA.id,
          {
            title: "Cross Tenant Create",
            chairName: "Outsider",
            startDate: "2026-08-10",
            endDate: "2026-08-11",
          },
          outsiderDeps
        )
      ).rejects.toThrow(ForbiddenError);
      await expect(
        updateAuthorizedActivity(
          wsA.id,
          actA.id,
          {
            title: "Cross Tenant Update",
            chairName: "Outsider",
            startDate: "2026-08-10",
            endDate: "2026-08-11",
            status: "active",
          },
          outsiderDeps
        )
      ).rejects.toThrow(ForbiddenError);
      await expect(
        archiveAuthorizedActivity(wsA.id, actA.id, outsiderDeps)
      ).rejects.toThrow(ForbiddenError);

      // Independent workspace strictly denies non-admin members
      const nonAdminIndepDeps = makeActivityDeps(live, nonAdminIndep.session);
      await expect(
        listWorkspaceActivities(indepWs.id, {}, nonAdminIndepDeps)
      ).rejects.toThrow(ForbiddenError);
      await expect(
        getAuthorizedActivity(indepWs.id, actIndep.id, nonAdminIndepDeps)
      ).rejects.toThrow(ForbiddenError);

      // Inactive and revoked memberships denied
      await expect(
        listWorkspaceActivities(wsA.id, {}, makeActivityDeps(live, inactiveUser.session))
      ).rejects.toThrow(ForbiddenError);
      await expect(
        getAuthorizedActivity(wsA.id, actA.id, makeActivityDeps(live, revokedUser.session))
      ).rejects.toThrow(ForbiddenError);
    });

    it("13. prevents cross-tenant activity ID enumeration (NotFound vs Forbidden)", async () => {
      const live = requireCtx();
      const adminA = await live.registerSyntheticUser("act-enum-a");
      const adminB = await live.registerSyntheticUser("act-enum-b");
      const memberA = await live.registerSyntheticUser("act-enum-mem-a");

      const wsA = await createTrackedWorkspace(live, adminA.session, {
        name: "Enum Workspace A",
        slugLabel: "act-enum-a",
        mode: "organization",
      });
      const wsB = await createTrackedWorkspace(live, adminB.session, {
        name: "Enum Workspace B",
        slugLabel: "act-enum-b",
        mode: "organization",
      });
      await addTrackedMembership(live, {
        workspaceId: wsA.id,
        userId: memberA.actor.userId,
        role: "anggota_internal",
        status: "active",
        invitedByUserId: adminA.actor.userId,
      });

      const actA = await createTrackedActivity(live, adminA.session, wsA.id, {
        title: "Activity A",
      });
      const actB = await createTrackedActivity(live, adminB.session, wsB.id, {
        title: "Activity B",
      });

      const missingId = randomUUID();
      const depsAdminA = makeActivityDeps(live, adminA.session);
      const depsAdminB = makeActivityDeps(live, adminB.session);
      const depsMemberA = makeActivityDeps(live, memberA.session);

      // Authorized member of wsA receives NotFoundError for missing ID AND for wsB's real activityId
      await expect(
        getAuthorizedActivity(wsA.id, missingId, depsAdminA)
      ).rejects.toThrow(NotFoundError);
      await expect(
        getAuthorizedActivity(wsA.id, actB.id, depsAdminA)
      ).rejects.toThrow(NotFoundError);

      // Outsider (adminB) querying wsA gets uniform ForbiddenError regardless of whether activityId exists
      await expect(
        getAuthorizedActivity(wsA.id, actA.id, depsAdminB)
      ).rejects.toThrow(ForbiddenError);
      await expect(
        getAuthorizedActivity(wsA.id, missingId, depsAdminB)
      ).rejects.toThrow(ForbiddenError);

      // Non-admin member attempting write on real OR missing activityId gets uniform ForbiddenError
      await expect(
        archiveAuthorizedActivity(wsA.id, actA.id, depsMemberA)
      ).rejects.toThrow(ForbiddenError);
      await expect(
        archiveAuthorizedActivity(wsA.id, missingId, depsMemberA)
      ).rejects.toThrow(ForbiddenError);
    });
  });

  // =========================================================================
  // Group C: Irreversible archive, immutability, DB constraints & concurrency
  // =========================================================================
  describe("C. Irreversible archive, immutability, and real PostgreSQL concurrency", () => {
    it("14-18. archives activity with actor metadata, keeps it readable, blocks updates/re-archive, and prevents restore or hard delete", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("act-arch-admin");
      const member = await live.registerSyntheticUser("act-arch-member");
      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Archive Lifecycle Workspace",
        slugLabel: "act-arch",
        mode: "organization",
      });
      await addTrackedMembership(live, {
        workspaceId: ws.id,
        userId: member.actor.userId,
        role: "anggota_internal",
        status: "active",
        invitedByUserId: admin.actor.userId,
      });

      const adminDeps = makeActivityDeps(live, admin.session);
      const memberDeps = makeActivityDeps(live, member.session);

      const created = await createTrackedActivity(live, admin.session, ws.id, {
        title: "Kegiatan Akan Diarsipkan",
        chairName: "Ketua Arsip",
        status: "completed",
      });

      // 14. Archive succeeds and persists actor & timestamp metadata
      const archived = await archiveAuthorizedActivity(
        ws.id,
        created.id,
        adminDeps
      );
      expect(archived.status).toBe("archived");
      expect(archived.isArchived).toBe(true);
      expect(archived.archivedAt).toBeTruthy();
      expect(archived.archivedByUserId).toBe(admin.actor.userId);
      expect(archived.canEdit).toBe(false);
      expect(archived.canArchive).toBe(false);

      const [dbArchived] = await live.db
        .select()
        .from(activityTable)
        .where(eq(activityTable.id, created.id));
      expect(dbArchived?.status).toBe("archived");
      expect(dbArchived?.archivedAt).not.toBeNull();
      expect(dbArchived?.archivedByUserId).toBe(admin.actor.userId);
      const originalArchivedAtMs = dbArchived!.archivedAt!.getTime();

      // 15. Archived activity remains readable to both admin and internal member
      const adminRead = await getAuthorizedActivity(ws.id, created.id, adminDeps);
      expect(adminRead.isArchived).toBe(true);
      expect(adminRead.canEdit).toBe(false);
      expect(adminRead.canArchive).toBe(false);

      const memberRead = await getAuthorizedActivity(ws.id, created.id, memberDeps);
      expect(memberRead.isArchived).toBe(true);
      expect(memberRead.canEdit).toBe(false);
      expect(memberRead.canArchive).toBe(false);

      const archivedList = await listWorkspaceActivities(
        ws.id,
        { status: "archived" },
        memberDeps
      );
      expect(archivedList.map((a) => a.id)).toEqual([created.id]);

      // 16. Archived activity cannot be updated
      await expect(
        updateAuthorizedActivity(
          ws.id,
          created.id,
          {
            title: "Attempted Post-Archive Mutation",
            chairName: "Ketua Arsip",
            startDate: created.startDate,
            endDate: created.endDate,
            status: "active",
          },
          adminDeps
        )
      ).rejects.toThrow(ForbiddenError);

      // 17. Archived activity cannot be archived again
      await expect(
        archiveAuthorizedActivity(ws.id, created.id, adminDeps)
      ).rejects.toThrow(ForbiddenError);

      const [afterBlockedOps] = await live.db
        .select()
        .from(activityTable)
        .where(eq(activityTable.id, created.id));
      expect(afterBlockedOps?.title).toBe("Kegiatan Akan Diarsipkan");
      expect(afterBlockedOps?.status).toBe("archived");
      expect(afterBlockedOps?.archivedAt?.getTime()).toBe(originalArchivedAtMs);
      expect(afterBlockedOps?.archivedByUserId).toBe(admin.actor.userId);

      // 18. No restore / hard-delete surface and DB check constraint blocks inconsistent archive state
      expect("DELETE" in activityCollectionRoute).toBe(false);
      expect("DELETE" in activityDetailRoute).toBe(false);
      expect("DELETE" in activityArchiveRoute).toBe(false);

      await expect(
        createWorkspaceActivity(
          ws.id,
          {
            title: "Direct Archived Create",
            chairName: "Ketua",
            startDate: "2026-08-10",
            endDate: "2026-08-12",
            status: "archived",
          },
          adminDeps
        )
      ).rejects.toThrow(ValidationError);

      let inconsistentArchiveErr: unknown;
      try {
        await live.db
          .update(activityTable)
          .set({ status: "active" }) // archived_at is still NOT NULL -> violates activity_archive_state_check
          .where(eq(activityTable.id, created.id));
      } catch (err) {
        inconsistentArchiveErr = err;
      }
      expect(inconsistentArchiveErr).toBeDefined();
      expect(extractPgErrorCode(inconsistentArchiveErr)).toBe("23514");
    });

    it("19. preserves the archive lock under concurrent PostgreSQL archive and update transactions", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("act-conc-upd");
      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Concurrent Archive/Update Workspace",
        slugLabel: "act-conc-u",
        mode: "organization",
      });
      const deps = makeActivityDeps(live, admin.session);

      // Part 1: True parallel Neon pool race (archive vs update with pre-authorized contexts)
      const raceAct = await createTrackedActivity(live, admin.session, ws.id, {
        title: "Race Initial Title",
        chairName: "Ketua Race",
        status: "active",
      });

      const [ctxRaceArchive, ctxRaceUpdate] = await Promise.all([
        authorizeActivityWrite(ws.id, raceAct.id, deps),
        authorizeActivityWrite(ws.id, raceAct.id, deps),
      ]);

      const [archiveRes, updateRes] = await Promise.allSettled([
        archiveActivityByAuthorizedContext(ctxRaceArchive),
        updateActivityByAuthorizedContext(ctxRaceUpdate, {
          title: "Race Concurrent Update Title",
          chairName: "Ketua Race",
          description: "Concurrent patch",
          period: "2026/2027",
          location: "Auditorium FSM UNDIP",
          status: "completed",
          startDate: raceAct.startDate,
          endDate: raceAct.endDate,
        }),
      ]);

      // Regardless of PostgreSQL lock acquisition order, archive MUST succeed and row MUST end archived.
      expect(archiveRes.status).toBe("fulfilled");
      if (updateRes.status === "rejected") {
        expect(updateRes.reason).toBeInstanceOf(ForbiddenError);
      }

      const [afterRace] = await live.db
        .select()
        .from(activityTable)
        .where(eq(activityTable.id, raceAct.id));
      expect(afterRace?.status).toBe("archived");
      expect(afterRace?.archivedAt).not.toBeNull();
      expect(afterRace?.archivedByUserId).toBe(admin.actor.userId);
      if (updateRes.status === "rejected") {
        expect(afterRace?.title).toBe("Race Initial Title");
      }

      // Part 2: Deterministic stale pre-archive sealed context MUST be rejected by conditional SQL WHERE
      const lockedAct = await createTrackedActivity(live, admin.session, ws.id, {
        title: "Stale Context Lock Title",
        chairName: "Ketua Lock",
        status: "active",
      });
      const ctxArchiveFirst = await authorizeActivityWrite(ws.id, lockedAct.id, deps);
      const staleUpdateCtx = await authorizeActivityWrite(ws.id, lockedAct.id, deps);

      const archivedNow = await archiveActivityByAuthorizedContext(ctxArchiveFirst);
      expect(archivedNow.status).toBe("archived");

      await expect(
        updateActivityByAuthorizedContext(staleUpdateCtx, {
          title: "Stale Pre-Archive Overwrite Attempt",
          chairName: "Ketua Lock",
          description: "",
          period: "2026/2027",
          location: "Auditorium FSM UNDIP",
          status: "active",
          startDate: lockedAct.startDate,
          endDate: lockedAct.endDate,
        })
      ).rejects.toThrow(ForbiddenError);

      const [afterStaleAttempt] = await live.db
        .select()
        .from(activityTable)
        .where(eq(activityTable.id, lockedAct.id));
      expect(afterStaleAttempt?.status).toBe("archived");
      expect(afterStaleAttempt?.title).toBe("Stale Context Lock Title");
    });

    it("20. allows exactly one winner under concurrent PostgreSQL double-archive transactions", async () => {
      const live = requireCtx();
      const admin1 = await live.registerSyntheticUser("act-darch-1");
      const admin2 = await live.registerSyntheticUser("act-darch-2");
      const ws = await createTrackedWorkspace(live, admin1.session, {
        name: "Concurrent Double Archive Workspace",
        slugLabel: "act-darch",
        mode: "organization",
      });
      await addTrackedMembership(live, {
        workspaceId: ws.id,
        userId: admin2.actor.userId,
        role: "admin_ketua_organisasi",
        status: "active",
        invitedByUserId: admin1.actor.userId,
      });

      const created = await createTrackedActivity(live, admin1.session, ws.id, {
        title: "Double Archive Contention Target",
        chairName: "Ketua",
        status: "active",
      });

      // Both admins pass pre-transaction authorization while archived_at IS NULL
      const [ctx1, ctx2] = await Promise.all([
        authorizeActivityWrite(ws.id, created.id, makeActivityDeps(live, admin1.session)),
        authorizeActivityWrite(ws.id, created.id, makeActivityDeps(live, admin2.session)),
      ]);

      const results = await Promise.allSettled([
        archiveActivityByAuthorizedContext(ctx1),
        archiveActivityByAuthorizedContext(ctx2),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]!.reason).toBeInstanceOf(ForbiddenError);

      const winner = fulfilled[0]!.value;
      const [dbRow] = await live.db
        .select()
        .from(activityTable)
        .where(eq(activityTable.id, created.id));
      expect(dbRow?.status).toBe("archived");
      expect(dbRow?.archivedByUserId).toBe(winner.archivedByUserId);
      expect(dbRow?.archivedAt?.toISOString()).toBe(winner.archivedAt);
    });
  });

  // =========================================================================
  // Group D: Complete exact-ID synthetic record cleanup verification
  // =========================================================================
  describe("D. Complete synthetic record cleanup (FK-safe ON DELETE RESTRICT)", () => {
    it("21. removes tracked activity, workspace_member, workspace, user, session, and account rows with zero leftovers", async () => {
      const live = requireCtx();
      const owner = await live.registerSyntheticUser("act-clean-owner");
      const secondAdmin = await live.registerSyntheticUser("act-clean-adm2");

      const ws = await createTrackedWorkspace(live, owner.session, {
        name: "Cleanup Verification Workspace",
        slugLabel: "act-clean",
        mode: "organization",
      });
      const secondMembershipId = await addTrackedMembership(live, {
        workspaceId: ws.id,
        userId: secondAdmin.actor.userId,
        role: "admin_ketua_organisasi",
        status: "active",
        invitedByUserId: owner.actor.userId,
      });

      // Activity created by secondAdmin (not workspace owner) and archived by owner
      // directly exercises `activity.created_by_user_id ON DELETE RESTRICT` during cleanup.
      const act = await createTrackedActivity(live, secondAdmin.session, ws.id, {
        title: "Cleanup FK Restrict Probe",
      });
      await archiveAuthorizedActivity(
        ws.id,
        act.id,
        makeActivityDeps(live, owner.session)
      );

      expect(live.tracker.getTrackedCounts()).toEqual({
        documents: 0,
        tasks: 0,
        divisions: 0,
        invitations: 0,
        activities: 1,
        memberships: 1,
        workspaces: 1,
        users: 2,
      });

      await live.tracker.cleanup();

      expect(live.tracker.getTrackedCounts()).toEqual({
        documents: 0,
        tasks: 0,
        divisions: 0,
        invitations: 0,
        activities: 0,
        memberships: 0,
        workspaces: 0,
        users: 0,
      });

      const [remActivities, remMembers, remWorkspaces, remUsers, remSessions, remAccounts] =
        await Promise.all([
          live.db
            .select({ id: activityTable.id })
            .from(activityTable)
            .where(eq(activityTable.id, act.id)),
          live.db
            .select({ id: workspaceMemberTable.id })
            .from(workspaceMemberTable)
            .where(
              eq(workspaceMemberTable.workspaceId, ws.id)
            ),
          live.db
            .select({ id: workspaceTable.id })
            .from(workspaceTable)
            .where(eq(workspaceTable.id, ws.id)),
          live.db
            .select({ id: userTable.id })
            .from(userTable)
            .where(
              inArray(userTable.id, [
                owner.actor.userId,
                secondAdmin.actor.userId,
              ])
            ),
          live.db
            .select({ id: sessionTable.id })
            .from(sessionTable)
            .where(
              inArray(sessionTable.userId, [
                owner.actor.userId,
                secondAdmin.actor.userId,
              ])
            ),
          live.db
            .select({ id: accountTable.id })
            .from(accountTable)
            .where(
              inArray(accountTable.userId, [
                owner.actor.userId,
                secondAdmin.actor.userId,
              ])
            ),
        ]);
      expect(secondMembershipId).toBeTruthy();

      expect(remActivities).toHaveLength(0);
      expect(remMembers).toHaveLength(0);
      expect(remWorkspaces).toHaveLength(0);
      expect(remUsers).toHaveLength(0);
      expect(remSessions).toHaveLength(0);
      expect(remAccounts).toHaveLength(0);
    });
  });
});
