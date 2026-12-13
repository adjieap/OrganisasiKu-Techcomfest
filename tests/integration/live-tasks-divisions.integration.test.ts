import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ServerSessionResult } from "@/lib/auth/session";
import { activityTask as activityTaskTable } from "@/lib/db/task-schema";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/errors/app-error";
import {
  archiveAuthorizedActivity,
  createWorkspaceActivity,
  getAuthorizedActivity,
  listWorkspaceActivities,
  type ActivityServiceDeps,
} from "@/server/services/activity.service";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  type MemberServiceDeps,
} from "@/server/services/member.service";
import {
  createActivityDivision,
  createActivityTask,
  deleteActivityDivision,
  getWorkspaceDeadlinesOverview,
  listActivityDivisions,
  listActivityTasks,
  updateActivityDivision,
  updateActivityTask,
  type TaskServiceDeps,
} from "@/server/services/task.service";
import {
  createUserWorkspace,
  type WorkspaceServiceDeps,
} from "@/server/services/workspace.service";
import {
  createLiveIntegrationContext,
  type LiveIntegrationContext,
} from "./harness";

describe("Live Neon Integration — Divisions, Tasks, Event Health & Deadlines (Milestone 4)", () => {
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
  ): WorkspaceServiceDeps & ActivityServiceDeps & TaskServiceDeps & MemberServiceDeps {
    return {
      requireSession: async () => session,
      getOptionalSession: async () => session,
      getDatabase: () => live.db,
    };
  }

  it("persists custom divisions, tasks, deterministic Event Health, completed_at check constraint, and Dashboard deadlines", async () => {
    const live = requireCtx();
    const admin = await live.registerSyntheticUser("m4-admin");
    const deps = makeDeps(live, admin.session);

    const ws = await createUserWorkspace(
      {
        name: "HMIF Milestone 4",
        slug: live.tracker.makeSyntheticSlug("hmif-m4"),
        mode: "organization",
        description: "Uji divisi dan tugas",
        activePeriod: "2026/2027",
      },
      deps
    );
    live.tracker.trackWorkspace(ws.id);

    const act1 = await createWorkspaceActivity(
      ws.id,
      {
        title: "INFEST 2026 Live Test",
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
        title: "LKMM-TD Live Test",
        chairName: "Dinda Safira",
        startDate: "2026-11-01",
        endDate: "2026-11-03",
        status: "planned",
        period: "2026/2027",
      },
      deps
    );
    live.tracker.trackActivity(act2.id);

    // 1. Create divisions & enforce case-insensitive uniqueness
    const divHumas = await createActivityDivision(
      ws.id,
      act1.id,
      { name: "Humas & Sponsorship", coordinatorName: "Sinta Dewi" },
      deps
    );
    live.tracker.trackDivision(divHumas.id);
    expect(divHumas.canDelete).toBe(true);

    await expect(
      createActivityDivision(
        ws.id,
        act1.id,
        { name: "  humas & sponsorship  " },
        deps
      )
    ).rejects.toThrow(ConflictError);

    const divEmpty = await createActivityDivision(
      ws.id,
      act1.id,
      { name: "Divisi Sementara" },
      deps
    );
    live.tracker.trackDivision(divEmpty.id);

    // Update coordinator without wiping name
    const renamed = await updateActivityDivision(
      ws.id,
      act1.id,
      divEmpty.id,
      { coordinatorName: "Bagas Mahendra" },
      deps
    );
    expect(renamed.name).toBe("Divisi Sementara");
    expect(renamed.coordinatorName).toBe("Bagas Mahendra");

    // Delete empty division succeeds
    const deleted = await deleteActivityDivision(
      ws.id,
      act1.id,
      divEmpty.id,
      deps
    );
    expect(deleted.deletedId).toBe(divEmpty.id);

    // Cross-activity division ID injection rejected
    await expect(
      createActivityTask(
        ws.id,
        act2.id,
        {
          divisionId: divHumas.id,
          title: "Tugas Lintas Kegiatan",
          assigneeName: "Sinta Dewi",
          dueDate: "2026-11-02",
        },
        deps
      )
    ).rejects.toThrow(NotFoundError);

    // 2. Create 3 tasks: 1 overdue, 1 upcoming, 1 cancelled
    const taskOverdue = await createActivityTask(
      ws.id,
      act1.id,
      {
        divisionId: divHumas.id,
        title: "Finalisasi MoU Media Partner",
        assigneeName: "Sinta Dewi",
        dueDate: "2020-01-10", // guaranteed overdue
        status: "in_progress",
      },
      deps
    );
    live.tracker.trackTask(taskOverdue.id);
    expect(taskOverdue.isOverdue).toBe(true);
    expect(taskOverdue.completedAt).toBeNull();

    const taskUpcoming = await createActivityTask(
      ws.id,
      act1.id,
      {
        divisionId: divHumas.id,
        title: "Konfirmasi Pembicara Keynote",
        assigneeName: "Clara Nabila",
        dueDate: "2030-10-10", // guaranteed future
        status: "todo",
      },
      deps
    );
    live.tracker.trackTask(taskUpcoming.id);

    const taskCancelled = await createActivityTask(
      ws.id,
      act1.id,
      {
        divisionId: divHumas.id,
        title: "Cetak Brosur Fisik (Batal)",
        assigneeName: "Reza Aditya",
        dueDate: "2020-01-05",
        status: "cancelled",
      },
      deps
    );
    live.tracker.trackTask(taskCancelled.id);

    // Division with tasks cannot be deleted -> 409
    await expect(
      deleteActivityDivision(ws.id, act1.id, divHumas.id, deps)
    ).rejects.toThrow(ConflictError);

    // Verify activity summary health: 0/2 completed (cancelled excluded!), 1 overdue -> Perlu Perhatian
    const actSummaryBefore = await getAuthorizedActivity(ws.id, act1.id, deps);
    expect(actSummaryBefore.divisionCount).toBe(1);
    expect(actSummaryBefore.health?.totalNonCancelledTasks).toBe(2);
    expect(actSummaryBefore.health?.cancelledTasks).toBe(1);
    expect(actSummaryBefore.health?.completedTasks).toBe(0);
    expect(actSummaryBefore.health?.overdueTasks).toBe(1);
    expect(actSummaryBefore.health?.completionPercentage).toBe(0);
    expect(actSummaryBefore.health?.needsAttention).toBe(true);

    // Verify Dashboard Deadlines Overview returns both incomplete non-cancelled tasks (overdue first!)
    const overviewBefore = await getWorkspaceDeadlinesOverview(ws.id, 10, deps);
    expect(overviewBefore.deadlines).toHaveLength(2);
    expect(overviewBefore.deadlines[0]?.id).toBe(taskOverdue.id);
    expect(overviewBefore.deadlines[0]?.isOverdue).toBe(true);
    expect(overviewBefore.overallHealth.needsAttention).toBe(true);

    // 3. Complete overdue task -> PostgreSQL sets completed_at IS NOT NULL & Event Health becomes 50% Sesuai Jadwal!
    const completedTask = await updateActivityTask(
      ws.id,
      act1.id,
      taskOverdue.id,
      { status: "done" },
      deps
    );
    expect(completedTask.status).toBe("done");
    expect(completedTask.completedAt).not.toBeNull();
    expect(completedTask.isOverdue).toBe(false);

    const [dbTask] = await live.db
      .select()
      .from(activityTaskTable)
      .where(eq(activityTaskTable.id, taskOverdue.id))
      .limit(1);
    expect(dbTask?.completedAt).toBeInstanceOf(Date);

    const listAfter = await listWorkspaceActivities(ws.id, {}, deps);
    const updatedAct1 = listAfter.find((a) => a.id === act1.id);
    expect(updatedAct1?.health?.completionPercentage).toBe(50);
    expect(updatedAct1?.health?.needsAttention).toBe(false);
    expect(updatedAct1?.health?.statusLabel).toBe("Sesuai Jadwal");

    const overviewAfter = await getWorkspaceDeadlinesOverview(ws.id, 10, deps);
    expect(overviewAfter.deadlines).toHaveLength(1);
    expect(overviewAfter.deadlines[0]?.id).toBe(taskUpcoming.id);
    expect(overviewAfter.overallHealth.completionPercentage).toBe(50);
    expect(overviewAfter.overallHealth.needsAttention).toBe(false);
  });

  it("enforces read-only RBAC for anggota_internal and immutable archive lock on divisions & tasks", async () => {
    const live = requireCtx();
    const admin = await live.registerSyntheticUser("m4-rbac-admin");
    const member = await live.registerSyntheticUser("m4-rbac-member");
    const adminDeps = makeDeps(live, admin.session);
    const memberDeps = makeDeps(live, member.session);

    const ws = await createUserWorkspace(
      {
        name: "BEM Archive & RBAC M4",
        slug: live.tracker.makeSyntheticSlug("bem-m4"),
        mode: "organization",
        description: "Uji RBAC dan kunci arsip",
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
        title: "Raker Pengurus M4",
        chairName: "Bagas Mahendra",
        startDate: "2026-09-10",
        endDate: "2026-09-12",
        status: "active",
      },
      adminDeps
    );
    live.tracker.trackActivity(act.id);

    const div = await createActivityDivision(
      ws.id,
      act.id,
      { name: "Divisi Acara" },
      adminDeps
    );
    live.tracker.trackDivision(div.id);

    const task = await createActivityTask(
      ws.id,
      act.id,
      {
        divisionId: div.id,
        title: "Susun Rundown Raker",
        assigneeName: "Laila Putri",
        dueDate: "2030-09-09",
      },
      adminDeps
    );
    live.tracker.trackTask(task.id);

    // Anggota Internal CAN read divisions, tasks, and deadlines, with canEdit=false
    const memberDivs = await listActivityDivisions(ws.id, act.id, memberDeps);
    expect(memberDivs).toHaveLength(1);
    expect(memberDivs[0]?.canEdit).toBe(false);

    const memberTasks = await listActivityTasks(ws.id, act.id, memberDeps);
    expect(memberTasks).toHaveLength(1);
    expect(memberTasks[0]?.canEdit).toBe(false);

    const memberDeadlines = await getWorkspaceDeadlinesOverview(
      ws.id,
      6,
      memberDeps
    );
    expect(memberDeadlines.deadlines).toHaveLength(1);

    // Anggota Internal CANNOT create/update/delete divisions or tasks
    await expect(
      createActivityDivision(ws.id, act.id, { name: "Ilegal" }, memberDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      createActivityTask(
        ws.id,
        act.id,
        {
          divisionId: div.id,
          title: "Tugas Ilegal",
          assigneeName: "Member",
          dueDate: "2030-09-10",
        },
        memberDeps
      )
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateActivityTask(ws.id, act.id, task.id, { status: "done" }, memberDeps)
    ).rejects.toThrow(ForbiddenError);

    // Archive activity -> permanently locks divisions & tasks (even for admin!)
    await archiveAuthorizedActivity(ws.id, act.id, adminDeps);

    await expect(
      createActivityDivision(ws.id, act.id, { name: "Pasca Arsip" }, adminDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateActivityTask(ws.id, act.id, task.id, { status: "done" }, adminDeps)
    ).rejects.toThrow(ForbiddenError);

    // Divisions & tasks remain 100% readable in archived read-only mode
    const archivedTasks = await listActivityTasks(ws.id, act.id, adminDeps);
    expect(archivedTasks).toHaveLength(1);
    expect(archivedTasks[0]?.canEdit).toBe(false);

    // Archived activity tasks disappear from active Dashboard Deadlines
    const deadlinesAfterArchive = await getWorkspaceDeadlinesOverview(
      ws.id,
      6,
      adminDeps
    );
    expect(deadlinesAfterArchive.deadlines).toHaveLength(0);
  });
});
