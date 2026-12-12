import { afterEach, describe, expect, it, vi } from "vitest";
import * as activityClientApi from "@/lib/api/activities";
import {
  apiArchiveWorkspaceActivity,
  apiCreateWorkspaceActivity,
  apiGetWorkspaceActivity,
  apiListWorkspaceActivities,
  apiUpdateWorkspaceActivity,
  createStaleRequestGuard,
  executeProductionActivityMutation,
  validateActivityForm,
} from "@/lib/api/activities";
import { ClientApiError } from "@/lib/auth/client";
import {
  calculateActivityHealth,
  createActivityInWorkspace,
  createSeedWorkspaceData,
} from "@/lib/demo";
import { toProjectedDemoActivity } from "@/components/demo-provider";
import type { ActivitySummaryDTO } from "@/types/activity";

const ADMIN_ACTIVITY_DTO: ActivitySummaryDTO = {
  id: "act-1",
  workspaceId: "ws-org",
  title: "LKMM Dasar 2026",
  description: "Pelatihan kepemimpinan mahasiswa baru.",
  period: "2026/2027",
  location: "Auditorium FSM UNDIP",
  chairName: "Dimas Pratama",
  status: "active",
  startDate: "2026-08-10",
  endDate: "2026-08-12",
  isArchived: false,
  archivedAt: null,
  archivedByUserId: null,
  canEdit: true,
  canArchive: true,
  createdByUserId: "user-admin",
  creatorName: "Nadia Admin",
  createdAt: "2026-07-01T00:00:00.000Z",
  updatedAt: "2026-07-01T00:00:00.000Z",
};

const ARCHIVED_ACTIVITY_DTO: ActivitySummaryDTO = {
  ...ADMIN_ACTIVITY_DTO,
  status: "archived",
  isArchived: true,
  archivedAt: "2026-09-01T10:00:00.000Z",
  archivedByUserId: "user-admin",
  canEdit: false,
  canArchive: false,
};

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Activity client API layer (Phase F.2.3)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("exposes archive-only API helpers and zero DELETE or restore helpers", () => {
    const exportedKeys = Object.keys(activityClientApi);
    expect(exportedKeys.some((k) => k.toLowerCase().includes("delete"))).toBe(
      false
    );
    expect(exportedKeys.some((k) => k.toLowerCase().includes("restore"))).toBe(
      false
    );
    expect(exportedKeys.some((k) => k.toLowerCase().includes("unarchive"))).toBe(
      false
    );
  });

  it("lists workspace activities with query parameters and AbortSignal", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(makeJsonResponse({ activities: [ADMIN_ACTIVITY_DTO] }));
    const controller = new AbortController();

    const list = await apiListWorkspaceActivities(
      "ws-org",
      { status: "active", period: "2026/2027", q: "LKMM" },
      { signal: controller.signal }
    );

    expect(list).toEqual([ADMIN_ACTIVITY_DTO]);
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/workspaces/ws-org/activities?status=active&period=2026%2F2027&q=LKMM",
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      })
    );
  });

  it("loads single activity detail and maps 404/403/500 to ClientApiError", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(makeJsonResponse({ activity: ADMIN_ACTIVITY_DTO }))
      .mockResolvedValueOnce(
        makeJsonResponse(
          { error: { code: "NOT_FOUND", message: "Kegiatan tidak ditemukan." } },
          404
        )
      )
      .mockResolvedValueOnce(
        makeJsonResponse(
          { error: { code: "FORBIDDEN", message: "Akses ditolak." } },
          403
        )
      );

    const detail = await apiGetWorkspaceActivity("ws-org", "act-1");
    expect(detail.id).toBe("act-1");

    await expect(
      apiGetWorkspaceActivity("ws-org", "act-missing")
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    await expect(
      apiGetWorkspaceActivity("ws-other", "act-1")
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("creates, updates, and archives activities via the approved endpoints", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        makeJsonResponse({ activity: ADMIN_ACTIVITY_DTO }, 201)
      )
      .mockResolvedValueOnce(
        makeJsonResponse(
          { activity: { ...ADMIN_ACTIVITY_DTO, title: "LKMM Updated" } },
          200
        )
      )
      .mockResolvedValueOnce(
        makeJsonResponse({ activity: ARCHIVED_ACTIVITY_DTO }, 200)
      );

    const created = await apiCreateWorkspaceActivity("ws-org", {
      title: ADMIN_ACTIVITY_DTO.title,
      chairName: ADMIN_ACTIVITY_DTO.chairName,
      startDate: ADMIN_ACTIVITY_DTO.startDate,
      endDate: ADMIN_ACTIVITY_DTO.endDate,
      status: "active",
      description: ADMIN_ACTIVITY_DTO.description,
      period: ADMIN_ACTIVITY_DTO.period,
      location: ADMIN_ACTIVITY_DTO.location,
    });
    expect(created.id).toBe("act-1");

    const updated = await apiUpdateWorkspaceActivity("ws-org", "act-1", {
      title: "LKMM Updated",
      chairName: ADMIN_ACTIVITY_DTO.chairName,
      startDate: ADMIN_ACTIVITY_DTO.startDate,
      endDate: ADMIN_ACTIVITY_DTO.endDate,
      status: "active",
      description: ADMIN_ACTIVITY_DTO.description,
      period: ADMIN_ACTIVITY_DTO.period,
      location: ADMIN_ACTIVITY_DTO.location,
    });
    expect(updated.title).toBe("LKMM Updated");

    const archived = await apiArchiveWorkspaceActivity("ws-org", "act-1");
    expect(archived.isArchived).toBe(true);
    expect(archived.canEdit).toBe(false);
    expect(archived.canArchive).toBe(false);

    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "/api/workspaces/ws-org/activities",
      expect.objectContaining({ method: "POST" })
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "/api/workspaces/ws-org/activities/act-1",
      expect.objectContaining({ method: "PATCH" })
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      3,
      "/api/workspaces/ws-org/activities/act-1/archive",
      expect.objectContaining({ method: "POST" })
    );
  });
});

describe("Activity form validation alignment (Phase F.2.3)", () => {
  const validForm = {
    title: "Seminar Nasional Informatika",
    chairName: "Raka Pratama",
    startDate: "2026-09-10",
    endDate: "2026-09-12",
    status: "planned",
    period: "2026/2027",
    location: "Auditorium FSM",
    description: "Ringkasan seminar.",
  };

  it("enforces required title, chairName, startDate, endDate, valid calendar dates, and endDate >= startDate", () => {
    const missingTitle = validateActivityForm("create", {
      ...validForm,
      title: "  ",
    });
    expect(missingTitle.ok).toBe(false);
    if (!missingTitle.ok) expect(missingTitle.fieldErrors.title).toBeTruthy();

    const missingChair = validateActivityForm("create", {
      ...validForm,
      chairName: "",
    });
    expect(missingChair.ok).toBe(false);
    if (!missingChair.ok)
      expect(missingChair.fieldErrors.chairName).toBeTruthy();

    const missingDates = validateActivityForm("create", {
      ...validForm,
      startDate: "",
      endDate: "",
    });
    expect(missingDates.ok).toBe(false);
    if (!missingDates.ok) {
      expect(missingDates.fieldErrors.startDate).toBeTruthy();
      expect(missingDates.fieldErrors.endDate).toBeTruthy();
    }

    const invalidCalendarDate = validateActivityForm("create", {
      ...validForm,
      startDate: "2026-02-29",
      endDate: "2026-03-01",
    });
    expect(invalidCalendarDate.ok).toBe(false);
    if (!invalidCalendarDate.ok) {
      expect(invalidCalendarDate.fieldErrors.startDate).toBeTruthy();
    }

    const invertedRange = validateActivityForm("edit", {
      ...validForm,
      startDate: "2026-09-15",
      endDate: "2026-09-10",
    });
    expect(invertedRange.ok).toBe(false);
    if (!invertedRange.ok) {
      expect(invertedRange.fieldErrors.endDate).toBeTruthy();
    }

    const archivedEdit = validateActivityForm("edit", {
      ...validForm,
      status: "archived",
    });
    expect(archivedEdit.ok).toBe(false);
    if (!archivedEdit.ok) {
      expect(archivedEdit.fieldErrors.status).toBeTruthy();
    }
  });

  it("accepts valid payload and normalizes optional empty period/location to null", () => {
    const res = validateActivityForm("create", {
      ...validForm,
      period: "  ",
      location: "",
      description: "",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.period).toBeNull();
    expect(res.data.location).toBeNull();
    expect(res.data.description).toBe("");
  });
});

describe("Stale-request guard, workspace isolation, and mutation safety (Phase F.2.3)", () => {
  it("prevents stale or out-of-order workspace responses from overwriting active workspace state", () => {
    const guard = createStaleRequestGuard();
    const seqWsA = guard.begin("ws-a");
    expect(guard.isCurrent(seqWsA, "ws-a")).toBe(true);

    // User switches to ws-b before ws-a response arrives
    const seqWsB = guard.begin("ws-b");
    expect(guard.isCurrent(seqWsA, "ws-a")).toBe(false);
    expect(guard.isCurrent(seqWsB, "ws-b")).toBe(true);

    // Sign-out invalidates all in-flight requests
    guard.invalidate();
    expect(guard.isCurrent(seqWsB, "ws-b")).toBe(false);
  });

  it("never triggers false-positive success on failure, refreshes on 403 archive lock, and handles 401 cleanly", async () => {
    const onSuccess = vi.fn();
    const onUnauthorized = vi.fn();
    const onForbiddenRefresh = vi.fn(async () => undefined);

    // 403 concurrent archive lock refreshes state and returns failure without success callback
    const res403 = await executeProductionActivityMutation({
      run: async () => {
        throw new ClientApiError(
          "Archived events are read-only and cannot be modified.",
          403,
          "FORBIDDEN"
        );
      },
      onSuccess,
      onUnauthorized,
      onForbiddenRefresh,
      fallbackError: "Gagal menyimpan.",
    });
    expect(res403.ok).toBe(false);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onForbiddenRefresh).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).not.toHaveBeenCalled();

    // 401 invokes unauthorized handler without calling onSuccess
    const res401 = await executeProductionActivityMutation({
      run: async () => {
        throw new ClientApiError("Unauthorized", 401, "UNAUTHORIZED");
      },
      onSuccess,
      onUnauthorized,
      onForbiddenRefresh,
      fallbackError: "Gagal menyimpan.",
    });
    expect(res401.ok).toBe(false);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();

    // Unexpected network error returns safe fallback without unhandled rejection
    const resNet = await executeProductionActivityMutation({
      run: async () => {
        throw new TypeError("Failed to fetch");
      },
      onSuccess,
      onUnauthorized,
      fallbackError: "Gagal menyimpan perubahan kegiatan.",
    });
    expect(resNet).toEqual({
      ok: false,
      error: "Gagal menyimpan perubahan kegiatan.",
    });
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("projects production DTOs with zero fabricated demo children and keeps local_demo store isolated", () => {
    const projected = toProjectedDemoActivity(ADMIN_ACTIVITY_DTO);
    expect(projected.divisions).toEqual([]);
    expect(projected.tasks).toEqual([]);
    expect(projected.documents).toEqual([]);
    expect(projected.externalMemberIds).toEqual([]);

    // Deterministic Event Health shows Belum Ada Data when no tasks exist
    const health = calculateActivityHealth(projected, "2026-08-11");
    expect(health.warningState).toBe("no_data");
    expect(health.warningLabel).toBe("Belum Ada Data");

    const archivedProjected = toProjectedDemoActivity(ARCHIVED_ACTIVITY_DTO);
    const archivedHealth = calculateActivityHealth(
      archivedProjected,
      "2026-09-02"
    );
    expect(archivedHealth.warningState).toBe("archived");

    // local_demo remains independently functional
    const demoSeed = createSeedWorkspaceData("2026-08-10");
    const createdDemo = createActivityInWorkspace(demoSeed, {
      title: "Demo Kegiatan Baru",
      period: "2026/2027",
      description: "Uji demo",
      location: "Kampus",
      status: "planned",
      startDate: "2026-08-15",
      endDate: "2026-08-16",
      chairName: "Pengurus Demo",
      divisionNames: ["Acara"],
    });
    expect(createdDemo.created.divisions).toHaveLength(1);
    expect(createdDemo.next.activities.length).toBe(
      demoSeed.activities.length + 1
    );
  });
});
