import type { IsoDateString, TaskStatus } from "./domain";

/**
 * Heuristic task-load classification for Workload Monitoring & My Tasks.
 *
 * IMPORTANT (TECHCOMFEST 2027 Digital Wellbeing Guideline):
 * This is strictly an operational task-volume & deadline heuristic — NEVER
 * a medical, psychological, or stress diagnosis of any user.
 */
export type WorkloadHeuristicLevel = "ringan" | "terukur" | "padat";

export const WORKLOAD_LEVEL_LABELS: Record<WorkloadHeuristicLevel, string> = {
  ringan: "Beban Ringan",
  terukur: "Beban Terukur",
  padat: "Beban Padat",
};

export interface WorkloadHeuristicInput {
  readonly activeTasksCount: number;
  readonly dueWithin7DaysCount: number;
  readonly overdueTasksCount: number;
}

/**
 * Deterministic operational workload heuristic:
 * - "padat"   : >= 1 overdue task OR >= 5 active tasks OR >= 3 tasks due within 7 days.
 * - "terukur" : >= 3 active tasks OR >= 2 tasks due within 7 days.
 * - "ringan"  : otherwise.
 */
export function evaluateWorkloadHeuristic(
  input: WorkloadHeuristicInput
): WorkloadHeuristicLevel {
  if (
    input.overdueTasksCount >= 1 ||
    input.activeTasksCount >= 5 ||
    input.dueWithin7DaysCount >= 3
  ) {
    return "padat";
  }
  if (input.activeTasksCount >= 3 || input.dueWithin7DaysCount >= 2) {
    return "terukur";
  }
  return "ringan";
}

export function addCalendarDaysIso(
  isoDate: IsoDateString,
  days: number
): IsoDateString {
  const parts = isoDate.split("-").map(Number);
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() + days);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export interface SupportiveEventHealthGuidance {
  readonly tone: "ok" | "warn" | "neutral";
  readonly headline: string;
  readonly suggestions: readonly string[];
}

/**
 * Deterministic supportive action recommendations for Event Health.
 * Focuses strictly on practical coordination actions (checking blockers,
 * redistributing tasks, adjusting deadlines) without mental-health labels.
 */
export function buildSupportiveEventHealthGuidance(input: {
  readonly isArchived: boolean;
  readonly nonCancelledCount: number;
  readonly completedCount: number;
  readonly overdueCount: number;
  readonly completionPercentage: number | null;
  readonly concentratedAssignee?: {
    readonly name: string;
    readonly activeCount: number;
    readonly totalActive: number;
  } | null;
}): SupportiveEventHealthGuidance {
  if (input.isArchived) {
    return {
      tone: "neutral",
      headline: "Arsip In-App aktif (Hanya Baca)",
      suggestions: [
        "Seluruh riwayat tugas dan tautan dokumen tetap dapat dipelajari untuk estafet kepengurusan periode berikutnya.",
      ],
    };
  }

  if (input.nonCancelledCount === 0) {
    return {
      tone: "neutral",
      headline: "Belum ada tugas aktif tercatat",
      suggestions: [
        "Susun divisi dan pecah target kegiatan menjadi tugas kecil dengan PIC serta tenggat jelas sejak awal.",
        "Hindari menumpuk seluruh persiapan mendekati hari-H agar ritme panitia tetap terjaga.",
      ],
    };
  }

  if (input.overdueCount > 0) {
    const suggestions: string[] = [
      "Hubungi PIC terkait untuk mengecek kendala teknis atau kebutuhan dukungan lintas divisi.",
      "Gunakan menu Pantauan Beban untuk membagi ulang tugas atau menyesuaikan tenggat agar tidak menumpuk.",
    ];
    if (input.concentratedAssignee) {
      suggestions.push(
        `Distribusi tugas aktif banyak tertumpu pada ${input.concentratedAssignee.name} (${input.concentratedAssignee.activeCount} dari ${input.concentratedAssignee.totalActive} tugas aktif) — pertimbangkan redistribusi.`
      );
    }
    return {
      tone: "warn",
      headline: `Langkah disarankan untuk ${input.overdueCount} tugas melewati tenggat`,
      suggestions,
    };
  }

  if (input.completionPercentage === 100) {
    return {
      tone: "ok",
      headline: "Seluruh tugas aktif selesai tepat waktu",
      suggestions: [
        "Pastikan tautan Proposal final, Notulen, dan LPJ sudah tersimpan di Cloud Document sebelum mengarsipkan kegiatan.",
      ],
    };
  }

  const suggestions: string[] = [
    "Pantau tugas dengan tenggat 7 hari ke depan agar koordinasi tetap tenang sebelum hari-H.",
  ];
  if (input.concentratedAssignee) {
    suggestions.unshift(
      `Sebagian besar tugas aktif tertumpu pada ${input.concentratedAssignee.name} (${input.concentratedAssignee.activeCount} dari ${input.concentratedAssignee.totalActive} tugas aktif). Tinjau Pantauan Beban untuk menyeimbangkan pembagian kerja.`
    );
  }

  return {
    tone: "ok",
    headline: "Pelaksanaan kegiatan sesuai jadwal",
    suggestions,
  };
}

export interface WorkloadTaskItemDTO {
  readonly id: string;
  readonly activityId: string;
  readonly activityTitle: string;
  readonly divisionId: string;
  readonly divisionName: string;
  readonly title: string;
  readonly assigneeName: string;
  readonly assigneeUserId: string | null;
  readonly dueDate: IsoDateString;
  readonly status: TaskStatus;
  readonly isOverdue: boolean;
  readonly isDueWithin7Days: boolean;
  readonly canEdit: boolean;
}

export interface AssigneeWorkloadSummaryDTO {
  readonly assigneeKey: string;
  readonly assigneeName: string;
  readonly activeTasksCount: number;
  readonly dueWithin7DaysCount: number;
  readonly overdueTasksCount: number;
  readonly completedTasksCount: number;
  readonly loadLevel: WorkloadHeuristicLevel;
  readonly loadLabel: string;
  readonly tasks: WorkloadTaskItemDTO[];
}

export interface WorkspaceWorkloadOverviewDTO {
  readonly referenceDate: IsoDateString;
  readonly windowEndDate: IsoDateString;
  readonly canRedistribute: boolean;
  readonly totalActiveTasks: number;
  readonly totalDueWithin7Days: number;
  readonly totalOverdueTasks: number;
  readonly overloadedCount: number;
  readonly assignees: AssigneeWorkloadSummaryDTO[];
  readonly activities: Array<{ readonly id: string; readonly title: string }>;
  readonly divisions: Array<{
    readonly id: string;
    readonly activityId: string;
    readonly name: string;
  }>;
}

export interface MyTasksOverviewDTO {
  readonly referenceDate: IsoDateString;
  readonly windowEndDate: IsoDateString;
  readonly actorName: string;
  readonly actorUserId: string;
  readonly canUpdateTaskStatus: boolean;
  readonly activeTasksCount: number;
  readonly dueWithin7DaysCount: number;
  readonly overdueTasksCount: number;
  readonly completedTasksCount: number;
  readonly loadLevel: WorkloadHeuristicLevel;
  readonly loadLabel: string;
  readonly tasks: WorkloadTaskItemDTO[];
  readonly activities: Array<{ readonly id: string; readonly title: string }>;
}

export interface RawTaskForWorkload {
  readonly id: string;
  readonly activityId: string;
  readonly activityTitle: string;
  readonly divisionId: string;
  readonly divisionName: string;
  readonly title: string;
  readonly assigneeName: string;
  readonly assigneeUserId: string | null;
  readonly dueDate: IsoDateString;
  readonly status: TaskStatus;
}

function normalizeAssigneeKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function taskPriorityRank(item: WorkloadTaskItemDTO): number {
  if (item.isOverdue) return 0;
  if (item.status === "in_progress") return 1;
  if (item.status === "todo") return 2;
  if (item.status === "done") return 3;
  return 4;
}

function compareWorkloadTasks(
  a: WorkloadTaskItemDTO,
  b: WorkloadTaskItemDTO
): number {
  const rankDiff = taskPriorityRank(a) - taskPriorityRank(b);
  if (rankDiff !== 0) return rankDiff;
  const dueDiff = a.dueDate.localeCompare(b.dueDate);
  if (dueDiff !== 0) return dueDiff;
  return a.title.localeCompare(b.title, "id-ID");
}

function toWorkloadItem(
  row: RawTaskForWorkload,
  referenceDate: IsoDateString,
  windowEndDate: IsoDateString,
  canEdit: boolean
): WorkloadTaskItemDTO {
  const isActive = row.status === "todo" || row.status === "in_progress";
  const isOverdue = isActive && row.dueDate < referenceDate;
  const isDueWithin7Days =
    isActive && row.dueDate >= referenceDate && row.dueDate <= windowEndDate;

  return {
    id: row.id,
    activityId: row.activityId,
    activityTitle: row.activityTitle,
    divisionId: row.divisionId,
    divisionName: row.divisionName,
    title: row.title,
    assigneeName: row.assigneeName,
    assigneeUserId: row.assigneeUserId,
    dueDate: row.dueDate,
    status: row.status,
    isOverdue,
    isDueWithin7Days,
    canEdit,
  };
}

/**
 * Pure deterministic aggregator for Workspace Workload Monitoring.
 * Excludes cancelled tasks from active workload counts.
 */
export function computeWorkspaceWorkloadOverview(params: {
  readonly tasks: readonly RawTaskForWorkload[];
  readonly activities: ReadonlyArray<{ readonly id: string; readonly title: string }>;
  readonly divisions: ReadonlyArray<{
    readonly id: string;
    readonly activityId: string;
    readonly name: string;
  }>;
  readonly referenceDate: IsoDateString;
  readonly canRedistribute: boolean;
  readonly activityIdFilter?: string | null;
  readonly divisionIdFilter?: string | null;
}): WorkspaceWorkloadOverviewDTO {
  const windowEndDate = addCalendarDaysIso(params.referenceDate, 7);

  const filteredRaw = params.tasks.filter((row) => {
    if (row.status === "cancelled") return false;
    if (
      params.activityIdFilter &&
      row.activityId !== params.activityIdFilter
    ) {
      return false;
    }
    if (
      params.divisionIdFilter &&
      row.divisionId !== params.divisionIdFilter
    ) {
      return false;
    }
    return true;
  });

  const byAssignee = new Map<
    string,
    {
      assigneeName: string;
      activeTasksCount: number;
      dueWithin7DaysCount: number;
      overdueTasksCount: number;
      completedTasksCount: number;
      tasks: WorkloadTaskItemDTO[];
    }
  >();

  let totalActiveTasks = 0;
  let totalDueWithin7Days = 0;
  let totalOverdueTasks = 0;

  for (const raw of filteredRaw) {
    const item = toWorkloadItem(
      raw,
      params.referenceDate,
      windowEndDate,
      params.canRedistribute
    );
    const key = normalizeAssigneeKey(raw.assigneeName) || "belum-ditentukan";
    const existing = byAssignee.get(key) ?? {
      assigneeName: raw.assigneeName.trim() || "Belum Ditentukan",
      activeTasksCount: 0,
      dueWithin7DaysCount: 0,
      overdueTasksCount: 0,
      completedTasksCount: 0,
      tasks: [],
    };

    if (item.status === "done") {
      existing.completedTasksCount += 1;
    } else {
      existing.activeTasksCount += 1;
      totalActiveTasks += 1;
      if (item.isOverdue) {
        existing.overdueTasksCount += 1;
        totalOverdueTasks += 1;
      }
      if (item.isDueWithin7Days) {
        existing.dueWithin7DaysCount += 1;
        totalDueWithin7Days += 1;
      }
    }

    existing.tasks.push(item);
    byAssignee.set(key, existing);
  }

  const levelOrder: Record<WorkloadHeuristicLevel, number> = {
    padat: 0,
    terukur: 1,
    ringan: 2,
  };

  const assignees: AssigneeWorkloadSummaryDTO[] = Array.from(
    byAssignee.entries()
  )
    .map(([assigneeKey, bucket]) => {
      const loadLevel = evaluateWorkloadHeuristic({
        activeTasksCount: bucket.activeTasksCount,
        dueWithin7DaysCount: bucket.dueWithin7DaysCount,
        overdueTasksCount: bucket.overdueTasksCount,
      });
      bucket.tasks.sort(compareWorkloadTasks);
      return {
        assigneeKey,
        assigneeName: bucket.assigneeName,
        activeTasksCount: bucket.activeTasksCount,
        dueWithin7DaysCount: bucket.dueWithin7DaysCount,
        overdueTasksCount: bucket.overdueTasksCount,
        completedTasksCount: bucket.completedTasksCount,
        loadLevel,
        loadLabel: WORKLOAD_LEVEL_LABELS[loadLevel],
        tasks: bucket.tasks,
      };
    })
    .sort((a, b) => {
      const levelDiff = levelOrder[a.loadLevel] - levelOrder[b.loadLevel];
      if (levelDiff !== 0) return levelDiff;
      if (b.overdueTasksCount !== a.overdueTasksCount) {
        return b.overdueTasksCount - a.overdueTasksCount;
      }
      if (b.activeTasksCount !== a.activeTasksCount) {
        return b.activeTasksCount - a.activeTasksCount;
      }
      return a.assigneeName.localeCompare(b.assigneeName, "id-ID");
    });

  const overloadedCount = assignees.filter(
    (a) => a.loadLevel === "padat"
  ).length;

  return {
    referenceDate: params.referenceDate,
    windowEndDate,
    canRedistribute: params.canRedistribute,
    totalActiveTasks,
    totalDueWithin7Days,
    totalOverdueTasks,
    overloadedCount,
    assignees,
    activities: [...params.activities],
    divisions: [...params.divisions],
  };
}

/**
 * Pure deterministic aggregator for My Tasks across non-archived activities.
 */
export function computeMyTasksOverview(params: {
  readonly tasks: readonly RawTaskForWorkload[];
  readonly actorUserId: string;
  readonly actorName: string;
  readonly referenceDate: IsoDateString;
  readonly canUpdateTaskStatus: boolean;
  readonly activityIdFilter?: string | null;
}): MyTasksOverviewDTO {
  const windowEndDate = addCalendarDaysIso(params.referenceDate, 7);
  const normalizedActor = normalizeAssigneeKey(params.actorName);

  const matchingRaw = params.tasks.filter((row) => {
    if (row.status === "cancelled") return false;
    const matchesUser =
      (row.assigneeUserId !== null &&
        row.assigneeUserId === params.actorUserId) ||
      (normalizedActor.length > 0 &&
        normalizeAssigneeKey(row.assigneeName) === normalizedActor);
    if (!matchesUser) return false;
    return true;
  });

  const activityMap = new Map<string, string>();
  for (const row of matchingRaw) {
    if (!activityMap.has(row.activityId)) {
      activityMap.set(row.activityId, row.activityTitle);
    }
  }

  const scopedRaw = params.activityIdFilter
    ? matchingRaw.filter((r) => r.activityId === params.activityIdFilter)
    : matchingRaw;

  let activeTasksCount = 0;
  let dueWithin7DaysCount = 0;
  let overdueTasksCount = 0;
  let completedTasksCount = 0;

  const tasks = scopedRaw
    .map((raw) =>
      toWorkloadItem(
        raw,
        params.referenceDate,
        windowEndDate,
        params.canUpdateTaskStatus
      )
    )
    .sort(compareWorkloadTasks);

  for (const item of tasks) {
    if (item.status === "done") {
      completedTasksCount += 1;
    } else {
      activeTasksCount += 1;
      if (item.isOverdue) overdueTasksCount += 1;
      if (item.isDueWithin7Days) dueWithin7DaysCount += 1;
    }
  }

  const loadLevel = evaluateWorkloadHeuristic({
    activeTasksCount,
    dueWithin7DaysCount,
    overdueTasksCount,
  });

  return {
    referenceDate: params.referenceDate,
    windowEndDate,
    actorName: params.actorName,
    actorUserId: params.actorUserId,
    canUpdateTaskStatus: params.canUpdateTaskStatus,
    activeTasksCount,
    dueWithin7DaysCount,
    overdueTasksCount,
    completedTasksCount,
    loadLevel,
    loadLabel: WORKLOAD_LEVEL_LABELS[loadLevel],
    tasks,
    activities: Array.from(activityMap.entries()).map(([id, title]) => ({
      id,
      title,
    })),
  };
}
