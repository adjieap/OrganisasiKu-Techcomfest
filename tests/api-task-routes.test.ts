import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/errors/app-error";
import {
  computeEventHealthSummary,
  type ActivityDivisionDTO,
  type ActivityTaskDTO,
  type WorkspaceDeadlinesOverviewDTO,
} from "@/types/task";

const mockListActivityDivisions = vi.fn();
const mockCreateActivityDivision = vi.fn();
const mockUpdateActivityDivision = vi.fn();
const mockDeleteActivityDivision = vi.fn();
const mockListActivityTasks = vi.fn();
const mockCreateActivityTask = vi.fn();
const mockUpdateActivityTask = vi.fn();
const mockGetWorkspaceDeadlinesOverview = vi.fn();

vi.mock("@/server/services/task.service", () => ({
  listActivityDivisions: (...args: unknown[]) =>
    mockListActivityDivisions(...args),
  createActivityDivision: (...args: unknown[]) =>
    mockCreateActivityDivision(...args),
  updateActivityDivision: (...args: unknown[]) =>
    mockUpdateActivityDivision(...args),
  deleteActivityDivision: (...args: unknown[]) =>
    mockDeleteActivityDivision(...args),
  listActivityTasks: (...args: unknown[]) => mockListActivityTasks(...args),
  createActivityTask: (...args: unknown[]) => mockCreateActivityTask(...args),
  updateActivityTask: (...args: unknown[]) => mockUpdateActivityTask(...args),
  getWorkspaceDeadlinesOverview: (...args: unknown[]) =>
    mockGetWorkspaceDeadlinesOverview(...args),
}));

import {
  GET as getDivisionsRoute,
  POST as postDivisionsRoute,
} from "@/app/api/workspaces/[workspaceId]/activities/[activityId]/divisions/route";
import {
  DELETE as deleteDivisionRoute,
  PATCH as patchDivisionRoute,
} from "@/app/api/workspaces/[workspaceId]/activities/[activityId]/divisions/[divisionId]/route";
import {
  GET as getTasksRoute,
  POST as postTasksRoute,
} from "@/app/api/workspaces/[workspaceId]/activities/[activityId]/tasks/route";
import { PATCH as patchTaskRoute } from "@/app/api/workspaces/[workspaceId]/activities/[activityId]/tasks/[taskId]/route";
import { GET as getDeadlinesRoute } from "@/app/api/workspaces/[workspaceId]/deadlines/route";

const SAMPLE_DIVISION: ActivityDivisionDTO = {
  id: "div-1",
  workspaceId: "ws-1",
  activityId: "act-1",
  name: "Humas & Sponsorship",
  description: "",
  coordinatorName: "Sinta Dewi",
  sortOrder: 0,
  health: computeEventHealthSummary({
    totalNonCancelledTasks: 2,
    completedTasks: 1,
    overdueTasks: 0,
  }),
  canEdit: true,
  canDelete: false,
  createdByUserId: "user-1",
  createdAt: "2026-05-15T00:00:00.000Z",
  updatedAt: "2026-05-15T00:00:00.000Z",
};

const SAMPLE_TASK: ActivityTaskDTO = {
  id: "task-1",
  workspaceId: "ws-1",
  activityId: "act-1",
  divisionId: "div-1",
  divisionName: "Humas & Sponsorship",
  title: "Finalisasi MoU Media Partner",
  description: "",
  assigneeName: "Sinta Dewi",
  assigneeUserId: null,
  dueDate: "2026-10-05",
  status: "todo",
  completedAt: null,
  isOverdue: false,
  canEdit: true,
  createdByUserId: "user-1",
  creatorName: "Nadia Kusuma",
  createdAt: "2026-05-15T00:00:00.000Z",
  updatedAt: "2026-05-15T00:00:00.000Z",
};

const SAMPLE_DEADLINES: WorkspaceDeadlinesOverviewDTO = {
  referenceDate: "2026-10-01",
  deadlines: [
    {
      id: "task-1",
      workspaceId: "ws-1",
      activityId: "act-1",
      activityTitle: "INFEST 2026",
      divisionId: "div-1",
      divisionName: "Humas & Sponsorship",
      title: "Finalisasi MoU Media Partner",
      assigneeName: "Sinta Dewi",
      dueDate: "2026-10-05",
      status: "todo",
      isOverdue: false,
    },
  ],
  overallHealth: computeEventHealthSummary({
    totalNonCancelledTasks: 2,
    completedTasks: 1,
    overdueTasks: 0,
  }),
};

describe("HTTP Route Handlers — Divisions, Tasks & Deadlines", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("handles GET & POST /divisions (200, 201, 400 invalid JSON, 409 duplicate)", async () => {
    mockListActivityDivisions.mockResolvedValueOnce([SAMPLE_DIVISION]);
    const listRes = await getDivisionsRoute(
      new Request("http://localhost/api/workspaces/ws-1/activities/act-1/divisions"),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(listRes.status).toBe(200);

    mockCreateActivityDivision.mockResolvedValueOnce(SAMPLE_DIVISION);
    const createRes = await postDivisionsRoute(
      new Request("http://localhost/api/workspaces/ws-1/activities/act-1/divisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Humas & Sponsorship" }),
      }),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(createRes.status).toBe(201);

    const badJsonRes = await postDivisionsRoute(
      new Request("http://localhost/api/workspaces/ws-1/activities/act-1/divisions", {
        method: "POST",
        body: "{not-json",
      }),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(badJsonRes.status).toBe(400);

    mockCreateActivityDivision.mockRejectedValueOnce(new ConflictError("Duplicate"));
    const dupRes = await postDivisionsRoute(
      new Request("http://localhost/api/workspaces/ws-1/activities/act-1/divisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Humas & Sponsorship" }),
      }),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(dupRes.status).toBe(409);
  });

  it("handles PATCH & DELETE /divisions/[divisionId]", async () => {
    mockUpdateActivityDivision.mockResolvedValueOnce(SAMPLE_DIVISION);
    const patchRes = await patchDivisionRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/divisions/div-1",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ coordinatorName: "Sinta Dewi" }),
        }
      ),
      {
        params: Promise.resolve({
          workspaceId: "ws-1",
          activityId: "act-1",
          divisionId: "div-1",
        }),
      }
    );
    expect(patchRes.status).toBe(200);

    mockDeleteActivityDivision.mockResolvedValueOnce({ deletedId: "div-1" });
    const delRes = await deleteDivisionRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/divisions/div-1",
        { method: "DELETE" }
      ),
      {
        params: Promise.resolve({
          workspaceId: "ws-1",
          activityId: "act-1",
          divisionId: "div-1",
        }),
      }
    );
    expect(delRes.status).toBe(200);

    mockDeleteActivityDivision.mockRejectedValueOnce(new ConflictError("Has tasks"));
    const conflictDelRes = await deleteDivisionRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/divisions/div-1",
        { method: "DELETE" }
      ),
      {
        params: Promise.resolve({
          workspaceId: "ws-1",
          activityId: "act-1",
          divisionId: "div-1",
        }),
      }
    );
    expect(conflictDelRes.status).toBe(409);
  });

  it("handles GET & POST /tasks and PATCH /tasks/[taskId]", async () => {
    mockListActivityTasks.mockResolvedValueOnce([SAMPLE_TASK]);
    const listRes = await getTasksRoute(
      new Request("http://localhost/api/workspaces/ws-1/activities/act-1/tasks"),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(listRes.status).toBe(200);

    mockCreateActivityTask.mockResolvedValueOnce(SAMPLE_TASK);
    const createRes = await postTasksRoute(
      new Request("http://localhost/api/workspaces/ws-1/activities/act-1/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          divisionId: "div-1",
          title: "Finalisasi MoU Media Partner",
          assigneeName: "Sinta Dewi",
          dueDate: "2026-10-05",
        }),
      }),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(createRes.status).toBe(201);

    mockUpdateActivityTask.mockResolvedValueOnce({
      ...SAMPLE_TASK,
      status: "done",
      completedAt: "2026-10-02T00:00:00.000Z",
    });
    const patchRes = await patchTaskRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/tasks/task-1",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "done" }),
        }
      ),
      {
        params: Promise.resolve({
          workspaceId: "ws-1",
          activityId: "act-1",
          taskId: "task-1",
        }),
      }
    );
    expect(patchRes.status).toBe(200);

    mockUpdateActivityTask.mockRejectedValueOnce(new NotFoundError("Missing"));
    const missingRes = await patchTaskRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/tasks/task-x",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "done" }),
        }
      ),
      {
        params: Promise.resolve({
          workspaceId: "ws-1",
          activityId: "act-1",
          taskId: "task-x",
        }),
      }
    );
    expect(missingRes.status).toBe(404);
  });

  it("handles GET /api/workspaces/[workspaceId]/deadlines", async () => {
    mockGetWorkspaceDeadlinesOverview.mockResolvedValueOnce(SAMPLE_DEADLINES);
    const okRes = await getDeadlinesRoute(
      new Request("http://localhost/api/workspaces/ws-1/deadlines?limit=6"),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(okRes.status).toBe(200);
    expect(mockGetWorkspaceDeadlinesOverview).toHaveBeenCalledWith("ws-1", 6);

    mockGetWorkspaceDeadlinesOverview.mockRejectedValueOnce(
      new ForbiddenError("Denied")
    );
    const forbiddenRes = await getDeadlinesRoute(
      new Request("http://localhost/api/workspaces/ws-1/deadlines"),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(forbiddenRes.status).toBe(403);
  });
});
