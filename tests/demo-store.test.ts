import { describe, expect, it } from "vitest";
import {
  addDocumentLinkInWorkspace,
  addTaskInWorkspace,
  calculateActivityHealth,
  calculateDashboardMetrics,
  calculateEventHealth,
  createActivityInWorkspace,
  createSeedWorkspaceData,
  deleteActivityInWorkspace,
  DEMO_STORAGE_KEY,
  deriveUpcomingDeadlines,
  isValidExternalHttpUrl,
  loadDemoWorkspace,
  resetDemoWorkspace,
  saveDemoWorkspace,
  updateActivityInWorkspace,
  updateActivityStatusInWorkspace,
  updateTaskStatusInWorkspace,
  type DemoTask,
} from "@/lib/demo";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("Demo Event Health deterministic rules", () => {
  const refDate = "2026-05-15";

  it("displays Belum Ada Data when there are no non-cancelled tasks", () => {
    const emptyHealth = calculateEventHealth([], refDate);
    expect(emptyHealth.completionPercentage).toBeNull();
    expect(emptyHealth.warningState).toBe("no_data");
    expect(emptyHealth.warningLabel).toBe("Belum Ada Data");

    const allCancelled: DemoTask[] = [
      {
        id: "t1",
        divisionId: "d1",
        title: "Cancelled item",
        assigneeName: "Nadia",
        dueDate: "2026-05-10",
        status: "cancelled",
      },
    ];
    const cancelledHealth = calculateEventHealth(allCancelled, refDate);
    expect(cancelledHealth.completionPercentage).toBeNull();
    expect(cancelledHealth.nonCancelledCount).toBe(0);
    expect(cancelledHealth.cancelledCount).toBe(1);
    expect(cancelledHealth.warningLabel).toBe("Belum Ada Data");
  });

  it("excludes cancelled tasks from denominator and flags overdue incomplete tasks as Perlu Perhatian", () => {
    const tasks: DemoTask[] = [
      {
        id: "t1",
        divisionId: "d1",
        title: "Done task",
        assigneeName: "A",
        dueDate: "2026-05-10",
        status: "done",
      },
      {
        id: "t2",
        divisionId: "d1",
        title: "Overdue incomplete",
        assigneeName: "B",
        dueDate: "2026-05-12",
        status: "in_progress",
      },
      {
        id: "t3",
        divisionId: "d1",
        title: "Upcoming todo",
        assigneeName: "C",
        dueDate: "2026-05-20",
        status: "todo",
      },
      {
        id: "t4",
        divisionId: "d1",
        title: "Cancelled task",
        assigneeName: "D",
        dueDate: "2026-05-01",
        status: "cancelled",
      },
    ];

    const health = calculateEventHealth(tasks, refDate);
    expect(health.completedCount).toBe(1);
    expect(health.nonCancelledCount).toBe(3);
    expect(health.cancelledCount).toBe(1);
    expect(health.completionPercentage).toBe(33);
    expect(health.overdueIncompleteCount).toBe(1);
    expect(health.warningState).toBe("needs_attention");
    expect(health.warningLabel).toBe("Perlu Perhatian");
  });

  it("marks archived activities as read-only archive state", () => {
    const seed = createSeedWorkspaceData(refDate);
    const archived = seed.activities.find((a) => a.status === "archived");
    expect(archived).toBeDefined();
    if (!archived) return;

    const health = calculateActivityHealth(archived, refDate);
    expect(health.warningState).toBe("archived");
    expect(health.warningLabel).toBe("Arsip · Hanya Baca");
    expect(health.completionPercentage).toBe(100);
  });
});

describe("Demo Dashboard derivations and CRUD operations", () => {
  const refDate = "2026-05-15";

  it("derives dashboard totals directly from workspace state and task totals", () => {
    const seed = createSeedWorkspaceData(refDate);
    const metrics = calculateDashboardMetrics(seed, refDate);

    expect(metrics.totalMembers).toBe(12);
    expect(metrics.internalMembers).toBe(10);
    expect(metrics.externalMembers).toBe(2);
    expect(metrics.activeActivitiesCount).toBe(2);
    expect(metrics.plannedActivitiesCount).toBe(1);
    expect(metrics.archivedActivitiesCount).toBe(1);
    expect(metrics.activitiesNeedingAttention).toBe(1);
    // Non-archived tasks: Semnas (3 done / 6 non-cancelled) + Abdimas (2 done / 4) + POMB (0 done / 2) = 5 / 12 = 42%
    expect(metrics.overallCompletedTasks).toBe(5);
    expect(metrics.overallNonCancelledTasks).toBe(12);
    expect(metrics.overallCompletionPercentage).toBe(42);

    const deadlines = deriveUpcomingDeadlines(seed.activities, refDate, 10);
    expect(deadlines.length).toBeGreaterThan(0);
    expect(deadlines[0]?.isOverdue).toBe(true);
    // Ensure sorted chronologically
    for (let i = 1; i < deadlines.length; i += 1) {
      const prev = deadlines[i - 1];
      const curr = deadlines[i];
      if (prev && curr) {
        expect(prev.dueDate <= curr.dueDate).toBe(true);
      }
    }
  });

  it("creates, updates, toggles tasks, and deletes non-archived activities while updating metrics", () => {
    const seed = createSeedWorkspaceData(refDate);

    const { next: withNew, created } = createActivityInWorkspace(seed, {
      title: "Workshop Keamanan Web Kampus",
      period: "2026/2027",
      description: "Pelatihan praktik pengamanan aplikasi web.",
      location: "Lab Informatika FSM",
      status: "active",
      startDate: "2026-05-18",
      endDate: "2026-05-20",
      chairName: "Rafi Pratama",
      divisionNames: ["Materi", "Teknis"],
    });

    expect(withNew.activities.length).toBe(seed.activities.length + 1);
    expect(created.divisions).toHaveLength(2);
    expect(calculateActivityHealth(created, refDate).warningLabel).toBe("Belum Ada Data");

    const withTask = addTaskInWorkspace(withNew, created.id, {
      divisionId: created.divisions[0]!.id,
      title: "Siapkan modul praktik",
      assigneeName: "Ilham Ramadhan",
      dueDate: "2026-05-19",
      status: "todo",
    });

    const addedTask = withTask.activities
      .find((a) => a.id === created.id)
      ?.tasks[0];
    expect(addedTask).toBeDefined();

    const withDoneTask = updateTaskStatusInWorkspace(
      withTask,
      created.id,
      addedTask!.id,
      "done",
    );
    const updatedActivity = withDoneTask.activities.find((a) => a.id === created.id)!;
    expect(calculateActivityHealth(updatedActivity, refDate).completionPercentage).toBe(100);

    const edited = updateActivityInWorkspace(withDoneTask, created.id, {
      title: "Workshop Keamanan Web Kampus 2026",
      period: "2026/2027",
      description: "Versi diperbarui.",
      location: "Ruang E101",
      status: "completed",
      startDate: "2026-05-18",
      endDate: "2026-05-21",
      chairName: "Bagas Mahendra",
    });
    expect(edited.activities.find((a) => a.id === created.id)?.status).toBe("completed");

    const afterDelete = deleteActivityInWorkspace(edited, created.id);
    expect(afterDelete.activities.some((a) => a.id === created.id)).toBe(false);
    expect(afterDelete.activities.length).toBe(seed.activities.length);
  });

  it("enforces read-only protection on archived activities", () => {
    const seed = createSeedWorkspaceData(refDate);
    const archived = seed.activities.find((a) => a.status === "archived")!;

    const afterEdit = updateActivityInWorkspace(seed, archived.id, {
      title: "Harus Gagal Diubah",
      period: "2099",
      description: "Should stay unchanged",
      location: "Nowhere",
      status: "active",
      startDate: "2026-01-01",
      endDate: "2026-01-02",
      chairName: "Tester",
    });
    expect(afterEdit.activities.find((a) => a.id === archived.id)?.title).toBe(
      archived.title,
    );

    const afterStatus = updateActivityStatusInWorkspace(seed, archived.id, "active");
    expect(afterStatus.activities.find((a) => a.id === archived.id)?.status).toBe(
      "archived",
    );

    const afterTaskAdd = addTaskInWorkspace(seed, archived.id, {
      divisionId: archived.divisions[0]!.id,
      title: "Tugas ilegal di arsip",
      assigneeName: "Nadia",
      dueDate: "2026-05-20",
    });
    expect(
      afterTaskAdd.activities.find((a) => a.id === archived.id)?.tasks.length,
    ).toBe(archived.tasks.length);

    const afterDocAdd = addDocumentLinkInWorkspace(
      seed,
      archived.id,
      {
        title: "Dokumen ilegal",
        category: "LPJ",
        url: "https://drive.google.com/file/d/test/view",
        visibility: "Internal Organisasi",
      },
      refDate,
    );
    expect(
      afterDocAdd.activities.find((a) => a.id === archived.id)?.documents.length,
    ).toBe(archived.documents.length);

    const afterDelete = deleteActivityInWorkspace(seed, archived.id);
    expect(afterDelete.activities.some((a) => a.id === archived.id)).toBe(true);
  });

  it("persists to storage, recovers from invalid JSON, and resets cleanly", () => {
    const storage = createMemoryStorage();
    const seed = createSeedWorkspaceData(refDate);
    const { next } = createActivityInWorkspace(seed, {
      title: "Kegiatan Persisten",
      period: "2026/2027",
      description: "",
      location: "Kampus",
      status: "planned",
      startDate: "2026-06-01",
      endDate: "2026-06-02",
      chairName: "Nadia Kusuma",
      divisionNames: ["Acara"],
    });

    saveDemoWorkspace(storage, next);
    const reloaded = loadDemoWorkspace(storage, refDate);
    expect(reloaded.activities.some((a) => a.title === "Kegiatan Persisten")).toBe(true);

    storage.setItem(DEMO_STORAGE_KEY, "{invalid json");
    const recovered = loadDemoWorkspace(storage, refDate);
    expect(recovered.activities.length).toBe(seed.activities.length);

    saveDemoWorkspace(storage, next);
    const reset = resetDemoWorkspace(storage, refDate);
    expect(reset.activities.some((a) => a.title === "Kegiatan Persisten")).toBe(false);
    expect(reset.activities.length).toBe(seed.activities.length);
  });

  it("validates external document URLs safely", () => {
    expect(isValidExternalHttpUrl("https://drive.google.com/file/d/abc/view")).toBe(true);
    expect(isValidExternalHttpUrl("http://docs.example.org/doc")).toBe(true);
    expect(isValidExternalHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isValidExternalHttpUrl("not-a-url")).toBe(false);
  });
});
