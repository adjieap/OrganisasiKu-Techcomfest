import type {
  DashboardMetrics,
  DemoActivity,
  DemoTask,
  DemoWorkspaceData,
  EventHealthSummary,
  UpcomingDeadlineItem,
} from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

export function getLocalTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysToIso(baseIso: string, deltaDays: number): string {
  const parts = baseIso.split("-");
  const year = Number(parts[0] ?? 2026);
  const month = Number(parts[1] ?? 1);
  const day = Number(parts[2] ?? 1);
  const utc = Date.UTC(year, month - 1, day) + deltaDays * DAY_MS;
  const date = new Date(utc);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function diffIsoDays(targetIso: string, referenceIso: string): number {
  const parse = (iso: string): number => {
    const parts = iso.split("-");
    const year = Number(parts[0] ?? 2026);
    const month = Number(parts[1] ?? 1);
    const day = Number(parts[2] ?? 1);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((parse(targetIso) - parse(referenceIso)) / DAY_MS);
}

export function isTaskOverdue(task: DemoTask, referenceDate: string): boolean {
  if (task.status === "done" || task.status === "cancelled") {
    return false;
  }
  return task.dueDate < referenceDate;
}

/**
 * Deterministic Event Health calculation aligned with PRODUCT.md:
 * - Completion = completed tasks / all non-cancelled tasks * 100%
 * - Cancelled tasks are excluded from the denominator
 * - Any overdue incomplete task triggers "Perlu Perhatian"
 * - Zero non-cancelled tasks displays "Belum Ada Data"
 * - Completion percentage and warning state remain distinct (no weighted score)
 */
export function calculateEventHealth(
  tasks: readonly DemoTask[],
  referenceDate: string,
  options?: { isArchived?: boolean },
): EventHealthSummary {
  let completedCount = 0;
  let nonCancelledCount = 0;
  let cancelledCount = 0;
  let overdueIncompleteCount = 0;

  for (const task of tasks) {
    if (task.status === "cancelled") {
      cancelledCount += 1;
      continue;
    }
    nonCancelledCount += 1;
    if (task.status === "done") {
      completedCount += 1;
    } else if (task.dueDate < referenceDate) {
      overdueIncompleteCount += 1;
    }
  }

  if (nonCancelledCount === 0) {
    return {
      completedCount: 0,
      nonCancelledCount: 0,
      cancelledCount,
      overdueIncompleteCount: 0,
      completionPercentage: null,
      warningState: options?.isArchived ? "archived" : "no_data",
      warningLabel: options?.isArchived ? "Arsip · Hanya Baca" : "Belum Ada Data",
    };
  }

  const completionPercentage = Math.round((completedCount / nonCancelledCount) * 100);

  if (options?.isArchived) {
    return {
      completedCount,
      nonCancelledCount,
      cancelledCount,
      overdueIncompleteCount,
      completionPercentage,
      warningState: "archived",
      warningLabel: "Arsip · Hanya Baca",
    };
  }

  if (overdueIncompleteCount > 0) {
    return {
      completedCount,
      nonCancelledCount,
      cancelledCount,
      overdueIncompleteCount,
      completionPercentage,
      warningState: "needs_attention",
      warningLabel: "Perlu Perhatian",
    };
  }

  return {
    completedCount,
    nonCancelledCount,
    cancelledCount,
    overdueIncompleteCount: 0,
    completionPercentage,
    warningState: "on_track",
    warningLabel: "Sesuai Jadwal",
  };
}

export function calculateActivityHealth(
  activity: DemoActivity,
  referenceDate: string,
): EventHealthSummary {
  return calculateEventHealth(activity.tasks, referenceDate, {
    isArchived: activity.status === "archived",
  });
}

export function calculateDashboardMetrics(
  data: DemoWorkspaceData,
  referenceDate: string,
): DashboardMetrics {
  const internalMembers = data.members.filter((m) => !m.isExternal).length;
  const externalMembers = data.members.filter((m) => m.isExternal).length;

  let activeActivitiesCount = 0;
  let plannedActivitiesCount = 0;
  let completedActivitiesCount = 0;
  let archivedActivitiesCount = 0;
  let overallCompletedTasks = 0;
  let overallNonCancelledTasks = 0;
  let activitiesNeedingAttention = 0;

  for (const activity of data.activities) {
    if (activity.status === "active") activeActivitiesCount += 1;
    else if (activity.status === "planned") plannedActivitiesCount += 1;
    else if (activity.status === "completed") completedActivitiesCount += 1;
    else if (activity.status === "archived") archivedActivitiesCount += 1;

    const health = calculateActivityHealth(activity, referenceDate);

    // Overall operational task completion aggregates all non-archived activities
    // using total task counts (never an unweighted average of activity percentages).
    if (activity.status !== "archived") {
      overallCompletedTasks += health.completedCount;
      overallNonCancelledTasks += health.nonCancelledCount;
      if (health.warningState === "needs_attention") {
        activitiesNeedingAttention += 1;
      }
    }
  }

  const overallCompletionPercentage =
    overallNonCancelledTasks === 0
      ? null
      : Math.round((overallCompletedTasks / overallNonCancelledTasks) * 100);

  return {
    totalMembers: data.members.length,
    internalMembers,
    externalMembers,
    activeActivitiesCount,
    plannedActivitiesCount,
    completedActivitiesCount,
    archivedActivitiesCount,
    overallCompletionPercentage,
    overallCompletedTasks,
    overallNonCancelledTasks,
    activitiesNeedingAttention,
  };
}

export function deriveUpcomingDeadlines(
  activities: readonly DemoActivity[],
  referenceDate: string,
  limit = 6,
): UpcomingDeadlineItem[] {
  const items: UpcomingDeadlineItem[] = [];

  for (const activity of activities) {
    if (activity.status === "archived") continue;
    const divisionMap = new Map(activity.divisions.map((div) => [div.id, div.name]));

    for (const task of activity.tasks) {
      if (task.status === "done" || task.status === "cancelled") continue;
      const daysDelta = diffIsoDays(task.dueDate, referenceDate);
      items.push({
        taskId: task.id,
        taskTitle: task.title,
        assigneeName: task.assigneeName,
        dueDate: task.dueDate,
        status: task.status,
        isOverdue: daysDelta < 0,
        daysDelta,
        activityId: activity.id,
        activityTitle: activity.title,
        divisionName: divisionMap.get(task.divisionId) ?? "Umum",
      });
    }
  }

  items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return items.slice(0, limit);
}

const MONTH_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

export function formatIndonesianDate(isoDate: string): string {
  const parts = isoDate.split("-");
  const year = parts[0] ?? "";
  const monthIndex = Number(parts[1] ?? 1) - 1;
  const day = Number(parts[2] ?? 1);
  const monthLabel = MONTH_ID[monthIndex] ?? "Jan";
  return `${day} ${monthLabel} ${year}`;
}

export function formatDateRange(startIso: string, endIso: string): string {
  if (startIso === endIso) {
    return formatIndonesianDate(startIso);
  }
  const startParts = startIso.split("-");
  const endParts = endIso.split("-");
  if (startParts[0] === endParts[0] && startParts[1] === endParts[1]) {
    const monthLabel = MONTH_ID[Number(startParts[1] ?? 1) - 1] ?? "Jan";
    return `${Number(startParts[2] ?? 1)}–${Number(endParts[2] ?? 1)} ${monthLabel} ${startParts[0]}`;
  }
  return `${formatIndonesianDate(startIso)} – ${formatIndonesianDate(endIso)}`;
}

export function formatRelativeDueLabel(daysDelta: number): string {
  if (daysDelta < 0) {
    return `Terlambat ${Math.abs(daysDelta)} hari`;
  }
  if (daysDelta === 0) {
    return "Hari ini";
  }
  if (daysDelta === 1) {
    return "Besok";
  }
  return `${daysDelta} hari lagi`;
}
