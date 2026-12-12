import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/errors/app-error";
import type { ActivitySummaryDTO } from "@/types/activity";

const mockListWorkspaceActivities = vi.fn();
const mockCreateWorkspaceActivity = vi.fn();
const mockGetAuthorizedActivity = vi.fn();
const mockUpdateAuthorizedActivity = vi.fn();
const mockArchiveAuthorizedActivity = vi.fn();

vi.mock("@/server/services/activity.service", () => ({
  listWorkspaceActivities: (...args: unknown[]) =>
    mockListWorkspaceActivities(...args),
  createWorkspaceActivity: (...args: unknown[]) =>
    mockCreateWorkspaceActivity(...args),
  getAuthorizedActivity: (...args: unknown[]) =>
    mockGetAuthorizedActivity(...args),
  updateAuthorizedActivity: (...args: unknown[]) =>
    mockUpdateAuthorizedActivity(...args),
  archiveAuthorizedActivity: (...args: unknown[]) =>
    mockArchiveAuthorizedActivity(...args),
}));

import * as activityCollectionRoute from "@/app/api/workspaces/[workspaceId]/activities/route";
import * as activityDetailRoute from "@/app/api/workspaces/[workspaceId]/activities/[activityId]/route";
import * as activityArchiveRoute from "@/app/api/workspaces/[workspaceId]/activities/[activityId]/archive/route";

const SAMPLE_ACTIVITY: ActivitySummaryDTO = {
  id: "act-1",
  workspaceId: "ws-hmif",
  title: "LKMM Dasar 2026",
  description: "Pelatihan kepemimpinan mahasiswa baru.",
  period: "2026/2027",
  location: "Auditorium FSM UNDIP",
  chairName: "Dimas Pratama",
  status: "planned",
  startDate: "2026-08-10",
  endDate: "2026-08-12",
  isArchived: false,
  archivedAt: null,
  archivedByUserId: null,
  canEdit: true,
  canArchive: true,
  createdByUserId: "user-1",
  creatorName: "Nadia Kusuma",
  createdAt: "2026-07-01T00:00:00.000Z",
  updatedAt: "2026-07-01T00:00:00.000Z",
};

describe("HTTP Route Handlers — /api/workspaces/[workspaceId]/activities/*", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("enforces archive-only contract: no DELETE handler on activity detail route", () => {
    expect("DELETE" in activityDetailRoute).toBe(false);
    expect("DELETE" in activityCollectionRoute).toBe(false);
    expect("DELETE" in activityArchiveRoute).toBe(false);
  });

  describe("GET /api/workspaces/[workspaceId]/activities", () => {
    it("returns 200 with workspace activities and forwards query filters", async () => {
      mockListWorkspaceActivities.mockResolvedValue([SAMPLE_ACTIVITY]);

      const req = new Request(
        "http://localhost:3000/api/workspaces/ws-hmif/activities?status=planned&period=2026%2F2027&q=LKMM"
      );
      const res = await activityCollectionRoute.GET(req, {
        params: Promise.resolve({ workspaceId: "ws-hmif" }),
      });

      expect(res.status).toBe(200);
      expect(mockListWorkspaceActivities).toHaveBeenCalledWith("ws-hmif", {
        status: "planned",
        period: "2026/2027",
        q: "LKMM",
      });
      const body = (await res.json()) as { activities: ActivitySummaryDTO[] };
      expect(body.activities).toHaveLength(1);
      expect(body.activities[0]?.id).toBe("act-1");
    });

    it("returns 401 when unauthenticated and 403 when cross-workspace", async () => {
      mockListWorkspaceActivities.mockRejectedValueOnce(new UnauthorizedError());
      const res401 = await activityCollectionRoute.GET(
        new Request("http://localhost:3000/api/workspaces/ws-hmif/activities"),
        { params: Promise.resolve({ workspaceId: "ws-hmif" }) }
      );
      expect(res401.status).toBe(401);

      mockListWorkspaceActivities.mockRejectedValueOnce(new ForbiddenError());
      const res403 = await activityCollectionRoute.GET(
        new Request("http://localhost:3000/api/workspaces/ws-other/activities"),
        { params: Promise.resolve({ workspaceId: "ws-other" }) }
      );
      expect(res403.status).toBe(403);
    });
  });

  describe("POST /api/workspaces/[workspaceId]/activities", () => {
    it("returns 201 on valid activity creation", async () => {
      mockCreateWorkspaceActivity.mockResolvedValue(SAMPLE_ACTIVITY);

      const req = new Request(
        "http://localhost:3000/api/workspaces/ws-hmif/activities",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: SAMPLE_ACTIVITY.title,
            chairName: SAMPLE_ACTIVITY.chairName,
            startDate: SAMPLE_ACTIVITY.startDate,
            endDate: SAMPLE_ACTIVITY.endDate,
          }),
        }
      );

      const res = await activityCollectionRoute.POST(req, {
        params: Promise.resolve({ workspaceId: "ws-hmif" }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as { activity: ActivitySummaryDTO };
      expect(body.activity.id).toBe("act-1");
    });

    it("returns 400 on invalid JSON without invoking service", async () => {
      const req = new Request(
        "http://localhost:3000/api/workspaces/ws-hmif/activities",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{bad-json",
        }
      );

      const res = await activityCollectionRoute.POST(req, {
        params: Promise.resolve({ workspaceId: "ws-hmif" }),
      });
      expect(res.status).toBe(400);
      expect(mockCreateWorkspaceActivity).not.toHaveBeenCalled();
    });

    it("returns 403 when internal member attempts creation", async () => {
      mockCreateWorkspaceActivity.mockRejectedValue(new ForbiddenError());

      const req = new Request(
        "http://localhost:3000/api/workspaces/ws-hmif/activities",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Unauthorized Activity" }),
        }
      );

      const res = await activityCollectionRoute.POST(req, {
        params: Promise.resolve({ workspaceId: "ws-hmif" }),
      });
      expect(res.status).toBe(403);
    });
  });

  describe("GET & PATCH /api/workspaces/[workspaceId]/activities/[activityId]", () => {
    it("returns 200 on authorized GET and 404 when absent in workspace", async () => {
      mockGetAuthorizedActivity.mockResolvedValueOnce(SAMPLE_ACTIVITY);
      const res200 = await activityDetailRoute.GET(
        new Request(
          "http://localhost:3000/api/workspaces/ws-hmif/activities/act-1"
        ),
        {
          params: Promise.resolve({
            workspaceId: "ws-hmif",
            activityId: "act-1",
          }),
        }
      );
      expect(res200.status).toBe(200);

      mockGetAuthorizedActivity.mockRejectedValueOnce(new NotFoundError());
      const res404 = await activityDetailRoute.GET(
        new Request(
          "http://localhost:3000/api/workspaces/ws-hmif/activities/act-missing"
        ),
        {
          params: Promise.resolve({
            workspaceId: "ws-hmif",
            activityId: "act-missing",
          }),
        }
      );
      expect(res404.status).toBe(404);
    });

    it("returns 200 on authorized PATCH, 400 on validation/JSON errors, and 403 on archived/unauthorized write", async () => {
      const updated = { ...SAMPLE_ACTIVITY, status: "active" as const };
      mockUpdateAuthorizedActivity.mockResolvedValueOnce(updated);

      const res200 = await activityDetailRoute.PATCH(
        new Request(
          "http://localhost:3000/api/workspaces/ws-hmif/activities/act-1",
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: updated.title,
              chairName: updated.chairName,
              startDate: updated.startDate,
              endDate: updated.endDate,
              status: "active",
            }),
          }
        ),
        {
          params: Promise.resolve({
            workspaceId: "ws-hmif",
            activityId: "act-1",
          }),
        }
      );
      expect(res200.status).toBe(200);

      const resBadJson = await activityDetailRoute.PATCH(
        new Request(
          "http://localhost:3000/api/workspaces/ws-hmif/activities/act-1",
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: "not-json",
          }
        ),
        {
          params: Promise.resolve({
            workspaceId: "ws-hmif",
            activityId: "act-1",
          }),
        }
      );
      expect(resBadJson.status).toBe(400);

      mockUpdateAuthorizedActivity.mockRejectedValueOnce(
        new ValidationError("Status tidak valid.")
      );
      const res400 = await activityDetailRoute.PATCH(
        new Request(
          "http://localhost:3000/api/workspaces/ws-hmif/activities/act-1",
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "archived" }),
          }
        ),
        {
          params: Promise.resolve({
            workspaceId: "ws-hmif",
            activityId: "act-1",
          }),
        }
      );
      expect(res400.status).toBe(400);

      mockUpdateAuthorizedActivity.mockRejectedValueOnce(
        new ForbiddenError("Archived events are read-only and cannot be modified.")
      );
      const res403 = await activityDetailRoute.PATCH(
        new Request(
          "http://localhost:3000/api/workspaces/ws-hmif/activities/act-1",
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: "Locked Edit" }),
          }
        ),
        {
          params: Promise.resolve({
            workspaceId: "ws-hmif",
            activityId: "act-1",
          }),
        }
      );
      expect(res403.status).toBe(403);
    });
  });

  describe("POST /api/workspaces/[workspaceId]/activities/[activityId]/archive", () => {
    it("returns 200 with archived read-only DTO and 403 when already archived or forbidden", async () => {
      const archivedDto: ActivitySummaryDTO = {
        ...SAMPLE_ACTIVITY,
        status: "archived",
        isArchived: true,
        archivedAt: "2026-09-01T00:00:00.000Z",
        archivedByUserId: "user-1",
        canEdit: false,
        canArchive: false,
      };
      mockArchiveAuthorizedActivity.mockResolvedValueOnce(archivedDto);

      const res200 = await activityArchiveRoute.POST(
        new Request(
          "http://localhost:3000/api/workspaces/ws-hmif/activities/act-1/archive",
          { method: "POST" }
        ),
        {
          params: Promise.resolve({
            workspaceId: "ws-hmif",
            activityId: "act-1",
          }),
        }
      );
      expect(res200.status).toBe(200);
      const body = (await res200.json()) as { activity: ActivitySummaryDTO };
      expect(body.activity.status).toBe("archived");
      expect(body.activity.isArchived).toBe(true);
      expect(body.activity.canEdit).toBe(false);
      expect(body.activity.canArchive).toBe(false);

      mockArchiveAuthorizedActivity.mockRejectedValueOnce(
        new ForbiddenError("Archived events are read-only and cannot be archived again.")
      );
      const res403 = await activityArchiveRoute.POST(
        new Request(
          "http://localhost:3000/api/workspaces/ws-hmif/activities/act-1/archive",
          { method: "POST" }
        ),
        {
          params: Promise.resolve({
            workspaceId: "ws-hmif",
            activityId: "act-1",
          }),
        }
      );
      expect(res403.status).toBe(403);
    });
  });
});
