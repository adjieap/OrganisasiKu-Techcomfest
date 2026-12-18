import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/errors/app-error";
import {
  myTasksQuerySchema,
  workloadQuerySchema,
} from "@/lib/validation/workload";
import {
  buildSupportiveEventHealthGuidance,
  computeMyTasksOverview,
  computeWorkspaceWorkloadOverview,
  evaluateWorkloadHeuristic,
  type MyTasksOverviewDTO,
  type RawTaskForWorkload,
  type WorkspaceWorkloadOverviewDTO,
} from "@/types/workload";

const mockGetWorkspaceWorkloadOverview = vi.fn();
const mockGetMyWorkspaceTasksOverview = vi.fn();

vi.mock("@/server/services/task.service", () => ({
  getWorkspaceWorkloadOverview: (...args: unknown[]) =>
    mockGetWorkspaceWorkloadOverview(...args),
  getMyWorkspaceTasksOverview: (...args: unknown[]) =>
    mockGetMyWorkspaceTasksOverview(...args),
}));

import { GET as getWorkloadRoute } from "@/app/api/workspaces/[workspaceId]/workload/route";
import { GET as getMyTasksRoute } from "@/app/api/workspaces/[workspaceId]/my-tasks/route";

const SAMPLE_RAW_TASKS: RawTaskForWorkload[] = [
  {
    id: "t-overdue",
    activityId: "act-1",
    activityTitle: "Seminar Nasional",
    divisionId: "div-1",
    divisionName: "Acara",
    title: "Konfirmasi pembicara kunci",
    assigneeName: "Clara Wijaya",
    assigneeUserId: "user-clara",
    dueDate: "2026-05-13",
    status: "in_progress",
  },
  {
    id: "t-due7",
    activityId: "act-1",
    activityTitle: "Seminar Nasional",
    divisionId: "div-2",
    divisionName: "Humas",
    title: "Follow up media partner",
    assigneeName: "Ilham Ramadhan",
    assigneeUserId: "user-ilham",
    dueDate: "2026-05-18",
    status: "todo",
  },
  {
    id: "t-later",
    activityId: "act-2",
    activityTitle: "Abdimas Rowosari",
    divisionId: "div-3",
    divisionName: "Materi",
    title: "Review modul UMKM",
    assigneeName: "Ilham Ramadhan",
    assigneeUserId: "user-ilham",
    dueDate: "2026-05-28",
    status: "in_progress",
  },
  {
    id: "t-done",
    activityId: "act-2",
    activityTitle: "Abdimas Rowosari",
    divisionId: "div-3",
    divisionName: "Materi",
    title: "Kirim surat kelurahan",
    assigneeName: "Ilham Ramadhan",
    assigneeUserId: "user-ilham",
    dueDate: "2026-05-10",
    status: "done",
  },
  {
    id: "t-cancelled",
    activityId: "act-1",
    activityTitle: "Seminar Nasional",
    divisionId: "div-2",
    divisionName: "Humas",
    title: "Cetak spanduk luar gedung",
    assigneeName: "Clara Wijaya",
    assigneeUserId: "user-clara",
    dueDate: "2026-05-10",
    status: "cancelled",
  },
];

describe("Workload Heuristic & Supportive Event Health Domain Rules", () => {
  it("classifies operational workload deterministically without medical/stress claims", () => {
    expect(
      evaluateWorkloadHeuristic({
        activeTasksCount: 1,
        dueWithin7DaysCount: 1,
        overdueTasksCount: 0,
      })
    ).toBe("ringan");

    expect(
      evaluateWorkloadHeuristic({
        activeTasksCount: 3,
        dueWithin7DaysCount: 0,
        overdueTasksCount: 0,
      })
    ).toBe("terukur");

    expect(
      evaluateWorkloadHeuristic({
        activeTasksCount: 2,
        dueWithin7DaysCount: 2,
        overdueTasksCount: 0,
      })
    ).toBe("terukur");

    expect(
      evaluateWorkloadHeuristic({
        activeTasksCount: 1,
        dueWithin7DaysCount: 0,
        overdueTasksCount: 1,
      })
    ).toBe("padat");

    expect(
      evaluateWorkloadHeuristic({
        activeTasksCount: 5,
        dueWithin7DaysCount: 0,
        overdueTasksCount: 0,
      })
    ).toBe("padat");

    expect(
      evaluateWorkloadHeuristic({
        activeTasksCount: 3,
        dueWithin7DaysCount: 3,
        overdueTasksCount: 0,
      })
    ).toBe("padat");
  });

  it("produces supportive operational guidance across Event Health states with zero mental-health labels", () => {
    const cases = [
      buildSupportiveEventHealthGuidance({
        isArchived: true,
        nonCancelledCount: 2,
        completedCount: 2,
        overdueCount: 0,
        completionPercentage: 100,
      }),
      buildSupportiveEventHealthGuidance({
        isArchived: false,
        nonCancelledCount: 0,
        completedCount: 0,
        overdueCount: 0,
        completionPercentage: null,
      }),
      buildSupportiveEventHealthGuidance({
        isArchived: false,
        nonCancelledCount: 6,
        completedCount: 3,
        overdueCount: 1,
        completionPercentage: 50,
        concentratedAssignee: { name: "Rafi Pratama", activeCount: 3, totalActive: 4 },
      }),
      buildSupportiveEventHealthGuidance({
        isArchived: false,
        nonCancelledCount: 4,
        completedCount: 4,
        overdueCount: 0,
        completionPercentage: 100,
      }),
      buildSupportiveEventHealthGuidance({
        isArchived: false,
        nonCancelledCount: 5,
        completedCount: 1,
        overdueCount: 0,
        completionPercentage: 20,
      }),
    ];

    expect(cases[0]?.tone).toBe("neutral");
    expect(cases[1]?.tone).toBe("neutral");
    expect(cases[2]?.tone).toBe("warn");
    expect(cases[2]?.suggestions.some((s) => s.includes("Rafi Pratama"))).toBe(
      true
    );
    expect(cases[3]?.tone).toBe("ok");
    expect(cases[4]?.tone).toBe("ok");

    for (const guidance of cases) {
      const combined = `${guidance.headline} ${guidance.suggestions.join(" ")}`;
      expect(combined).not.toMatch(/stres|depresi|burnout|cemas|mental/i);
    }
  });

  it("computes Workspace Workload Overview accurately (excludes cancelled tasks, applies activity/division filters)", () => {
    const overview = computeWorkspaceWorkloadOverview({
      tasks: SAMPLE_RAW_TASKS,
      activities: [
        { id: "act-1", title: "Seminar Nasional" },
        { id: "act-2", title: "Abdimas Rowosari" },
      ],
      divisions: [
        { id: "div-1", activityId: "act-1", name: "Acara" },
        { id: "div-2", activityId: "act-1", name: "Humas" },
        { id: "div-3", activityId: "act-2", name: "Materi" },
      ],
      referenceDate: "2026-05-15",
      canRedistribute: true,
    });

    // Cancelled task t-cancelled must be excluded
    expect(overview.totalActiveTasks).toBe(3);
    expect(overview.totalOverdueTasks).toBe(1);
    expect(overview.totalDueWithin7Days).toBe(1);
    expect(overview.overloadedCount).toBe(1);
    // Padat assignee sorted first
    expect(overview.assignees[0]?.assigneeName).toBe("Clara Wijaya");
    expect(overview.assignees[0]?.loadLevel).toBe("padat");
    expect(overview.assignees[0]?.tasks).toHaveLength(1);
    expect(overview.assignees[1]?.assigneeName).toBe("Ilham Ramadhan");
    expect(overview.assignees[1]?.activeTasksCount).toBe(2);
    expect(overview.assignees[1]?.completedTasksCount).toBe(1);

    const filteredByDivision = computeWorkspaceWorkloadOverview({
      tasks: SAMPLE_RAW_TASKS,
      activities: [{ id: "act-1", title: "Seminar Nasional" }],
      divisions: [{ id: "div-1", activityId: "act-1", name: "Acara" }],
      referenceDate: "2026-05-15",
      canRedistribute: false,
      activityIdFilter: "act-1",
      divisionIdFilter: "div-1",
    });

    expect(filteredByDivision.totalActiveTasks).toBe(1);
    expect(filteredByDivision.canRedistribute).toBe(false);
    expect(filteredByDivision.assignees).toHaveLength(1);
  });

  it("computes My Tasks Overview sorted by priority (overdue -> in_progress -> todo -> done)", () => {
    const myTasks = computeMyTasksOverview({
      tasks: SAMPLE_RAW_TASKS,
      actorUserId: "user-ilham",
      actorName: "Ilham Ramadhan",
      referenceDate: "2026-05-15",
      canUpdateTaskStatus: false,
    });

    expect(myTasks.activeTasksCount).toBe(2);
    expect(myTasks.dueWithin7DaysCount).toBe(1);
    expect(myTasks.overdueTasksCount).toBe(0);
    expect(myTasks.completedTasksCount).toBe(1);
    expect(myTasks.canUpdateTaskStatus).toBe(false);
    // in_progress comes before todo, which comes before done
    expect(myTasks.tasks.map((t) => t.id)).toEqual([
      "t-later",
      "t-due7",
      "t-done",
    ]);
    expect(myTasks.activities).toHaveLength(2);
  });

  it("enforces strict Zod query validation for workload and my-tasks endpoints", () => {
    expect(
      workloadQuerySchema.safeParse({ activityId: "act-1", divisionId: "div-1" })
        .success
    ).toBe(true);
    expect(workloadQuerySchema.safeParse({}).success).toBe(true);
    expect(
      workloadQuerySchema.safeParse({ activityId: "act-1", extra: "bad" })
        .success
    ).toBe(false);
    expect(myTasksQuerySchema.safeParse({ activityId: "" }).success).toBe(false);
  });
});

describe("HTTP Route Handlers — /workload & /my-tasks Security & Status Codes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const SAMPLE_WORKLOAD_DTO: WorkspaceWorkloadOverviewDTO = {
    referenceDate: "2026-05-15",
    windowEndDate: "2026-05-22",
    canRedistribute: true,
    totalActiveTasks: 3,
    totalDueWithin7Days: 1,
    totalOverdueTasks: 1,
    overloadedCount: 1,
    assignees: [],
    activities: [],
    divisions: [],
  };

  const SAMPLE_MY_TASKS_DTO: MyTasksOverviewDTO = {
    referenceDate: "2026-05-15",
    windowEndDate: "2026-05-22",
    actorName: "Ilham Ramadhan",
    actorUserId: "user-ilham",
    canUpdateTaskStatus: false,
    activeTasksCount: 2,
    dueWithin7DaysCount: 1,
    overdueTasksCount: 0,
    completedTasksCount: 1,
    loadLevel: "ringan",
    loadLabel: "Beban Ringan",
    tasks: [],
    activities: [],
  };

  it("returns 200 and forwards optional filters on GET /workload", async () => {
    mockGetWorkspaceWorkloadOverview.mockResolvedValueOnce(SAMPLE_WORKLOAD_DTO);

    const res = await getWorkloadRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/workload?activityId=act-1&divisionId=div-2"
      ),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as WorkspaceWorkloadOverviewDTO;
    expect(body.totalActiveTasks).toBe(3);
    expect(mockGetWorkspaceWorkloadOverview).toHaveBeenCalledWith("ws-1", {
      activityId: "act-1",
      divisionId: "div-2",
    });
  });

  it("maps 401, 403, and 400 errors accurately on GET /workload", async () => {
    mockGetWorkspaceWorkloadOverview.mockRejectedValueOnce(
      new UnauthorizedError()
    );
    const unauthRes = await getWorkloadRoute(
      new Request("http://localhost/api/workspaces/ws-1/workload"),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(unauthRes.status).toBe(401);

    mockGetWorkspaceWorkloadOverview.mockRejectedValueOnce(
      new ForbiddenError("Akses ditolak")
    );
    const forbiddenRes = await getWorkloadRoute(
      new Request("http://localhost/api/workspaces/ws-other/workload"),
      { params: Promise.resolve({ workspaceId: "ws-other" }) }
    );
    expect(forbiddenRes.status).toBe(403);

    mockGetWorkspaceWorkloadOverview.mockRejectedValueOnce(
      new ValidationError("Filter tidak valid")
    );
    const badReqRes = await getWorkloadRoute(
      new Request("http://localhost/api/workspaces/ws-1/workload?activityId="),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(badReqRes.status).toBe(400);
  });

  it("returns 200 and enforces 401/403 security on GET /my-tasks", async () => {
    mockGetMyWorkspaceTasksOverview.mockResolvedValueOnce(SAMPLE_MY_TASKS_DTO);
    const okRes = await getMyTasksRoute(
      new Request("http://localhost/api/workspaces/ws-1/my-tasks?activityId=act-1"),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as MyTasksOverviewDTO;
    expect(body.actorName).toBe("Ilham Ramadhan");
    expect(mockGetMyWorkspaceTasksOverview).toHaveBeenCalledWith("ws-1", {
      activityId: "act-1",
    });

    mockGetMyWorkspaceTasksOverview.mockRejectedValueOnce(
      new ForbiddenError("Cross-workspace denied")
    );
    const deniedRes = await getMyTasksRoute(
      new Request("http://localhost/api/workspaces/ws-other/my-tasks"),
      { params: Promise.resolve({ workspaceId: "ws-other" }) }
    );
    expect(deniedRes.status).toBe(403);
  });
});
