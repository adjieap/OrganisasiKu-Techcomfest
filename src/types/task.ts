import type { IsoDateString, TaskStatus } from "./domain";

export type EventHealthStatusLabel =
  | "Belum Ada Data"
  | "Perlu Perhatian"
  | "Sesuai Jadwal";

/**
 * Deterministic Event Health summary matching PRODUCT.md:
 * - Completion = completed tasks / all non-cancelled tasks * 100%
 * - Cancelled tasks are strictly excluded from the denominator.
 * - Any overdue incomplete task triggers `needsAttention = true` ("Perlu Perhatian").
 * - Zero non-cancelled tasks yields `completionPercentage = null` ("Belum Ada Data").
 */
export interface ActivityHealthSummaryDTO {
  readonly totalNonCancelledTasks: number;
  readonly completedTasks: number;
  readonly cancelledTasks: number;
  readonly overdueTasks: number;
  readonly completionPercentage: number | null;
  readonly needsAttention: boolean;
  readonly statusLabel: EventHealthStatusLabel;
}

export function computeEventHealthSummary(counts: {
  readonly totalNonCancelledTasks: number;
  readonly completedTasks: number;
  readonly cancelledTasks?: number;
  readonly overdueTasks: number;
}): ActivityHealthSummaryDTO {
  const totalNonCancelledTasks = Math.max(
    0,
    Math.trunc(counts.totalNonCancelledTasks)
  );
  const completedTasks = Math.min(
    totalNonCancelledTasks,
    Math.max(0, Math.trunc(counts.completedTasks))
  );
  const cancelledTasks = Math.max(0, Math.trunc(counts.cancelledTasks ?? 0));
  const overdueTasks = Math.max(0, Math.trunc(counts.overdueTasks));

  if (totalNonCancelledTasks === 0) {
    return {
      totalNonCancelledTasks: 0,
      completedTasks: 0,
      cancelledTasks,
      overdueTasks: 0,
      completionPercentage: null,
      needsAttention: false,
      statusLabel: "Belum Ada Data",
    };
  }

  const completionPercentage = Math.round(
    (completedTasks / totalNonCancelledTasks) * 100
  );
  const needsAttention = overdueTasks > 0;

  return {
    totalNonCancelledTasks,
    completedTasks,
    cancelledTasks,
    overdueTasks,
    completionPercentage,
    needsAttention,
    statusLabel: needsAttention ? "Perlu Perhatian" : "Sesuai Jadwal",
  };
}

export interface ActivityDivisionDTO {
  readonly id: string;
  readonly workspaceId: string;
  readonly activityId: string;
  readonly name: string;
  readonly description: string;
  readonly coordinatorName: string | null;
  readonly sortOrder: number;
  readonly health: ActivityHealthSummaryDTO;
  readonly canEdit: boolean;
  readonly canDelete: boolean;
  readonly createdByUserId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ActivityTaskDTO {
  readonly id: string;
  readonly workspaceId: string;
  readonly activityId: string;
  readonly divisionId: string;
  readonly divisionName: string;
  readonly title: string;
  readonly description: string;
  readonly assigneeName: string;
  readonly assigneeUserId: string | null;
  readonly dueDate: IsoDateString;
  readonly status: TaskStatus;
  readonly completedAt: string | null;
  readonly isOverdue: boolean;
  readonly canEdit: boolean;
  readonly createdByUserId: string;
  readonly creatorName: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface WorkspaceDeadlineDTO {
  readonly id: string;
  readonly workspaceId: string;
  readonly activityId: string;
  readonly activityTitle: string;
  readonly divisionId: string;
  readonly divisionName: string;
  readonly title: string;
  readonly assigneeName: string;
  readonly dueDate: IsoDateString;
  readonly status: TaskStatus;
  readonly isOverdue: boolean;
}

export interface WorkspaceDeadlinesOverviewDTO {
  readonly referenceDate: IsoDateString;
  readonly deadlines: WorkspaceDeadlineDTO[];
  readonly overallHealth: ActivityHealthSummaryDTO;
}
