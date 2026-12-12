export type DemoActivityStatus = "active" | "planned" | "completed" | "archived";

export type DemoTaskStatus = "todo" | "in_progress" | "done" | "cancelled";

export type DemoDocumentCategory = "Proposal" | "Surat" | "Notulen" | "LPJ";

export type DemoRole =
  | "Admin/ketua organisasi"
  | "Ketua panitia"
  | "Koordinator divisi"
  | "Anggota internal"
  | "Panitia eksternal";

export interface DemoOrganization {
  id: string;
  name: string;
  shortName: string;
  institution: string;
  activePeriod: string;
  currentOperatorName: string;
  currentOperatorRole: DemoRole;
}

export interface DemoMember {
  id: string;
  name: string;
  nim: string;
  department: string;
  role: DemoRole;
  isExternal: boolean;
}

export interface DemoDivision {
  id: string;
  name: string;
  coordinatorMemberId: string | null;
  memberIds: string[];
}

export interface DemoTask {
  id: string;
  divisionId: string;
  title: string;
  assigneeName: string;
  dueDate: string; // YYYY-MM-DD
  status: DemoTaskStatus;
}

export interface DemoDocumentLink {
  id: string;
  title: string;
  category: DemoDocumentCategory;
  url: string;
  visibility: "Seluruh Panitia" | "Pengurus & Koordinator" | "Internal Organisasi";
  updatedAt: string; // YYYY-MM-DD
}

export interface DemoActivity {
  id: string;
  title: string;
  period: string;
  description: string;
  location: string;
  status: DemoActivityStatus;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  chairName: string;
  divisions: DemoDivision[];
  tasks: DemoTask[];
  documents: DemoDocumentLink[];
  externalMemberIds: string[];
}

export interface DemoWorkspaceData {
  schemaVersion: 1;
  organization: DemoOrganization;
  members: DemoMember[];
  activities: DemoActivity[];
}

export type EventHealthWarningState =
  | "no_data"
  | "needs_attention"
  | "on_track"
  | "archived";

export interface EventHealthSummary {
  completedCount: number;
  nonCancelledCount: number;
  cancelledCount: number;
  overdueIncompleteCount: number;
  completionPercentage: number | null;
  warningState: EventHealthWarningState;
  warningLabel: string;
}

export interface DashboardMetrics {
  totalMembers: number;
  internalMembers: number;
  externalMembers: number;
  activeActivitiesCount: number;
  plannedActivitiesCount: number;
  completedActivitiesCount: number;
  archivedActivitiesCount: number;
  overallCompletionPercentage: number | null;
  overallCompletedTasks: number;
  overallNonCancelledTasks: number;
  activitiesNeedingAttention: number;
}

export interface UpcomingDeadlineItem {
  taskId: string;
  taskTitle: string;
  assigneeName: string;
  dueDate: string;
  status: DemoTaskStatus;
  isOverdue: boolean;
  daysDelta: number;
  activityId: string;
  activityTitle: string;
  divisionName: string;
}

export interface CreateActivityInput {
  title: string;
  period: string;
  description: string;
  location: string;
  status: Exclude<DemoActivityStatus, "archived">;
  startDate: string;
  endDate: string;
  chairName: string;
  divisionNames: string[];
}

export interface UpdateActivityInput {
  title: string;
  period: string;
  description: string;
  location: string;
  status: DemoActivityStatus;
  startDate: string;
  endDate: string;
  chairName: string;
}

export interface CreateTaskInput {
  divisionId: string;
  title: string;
  assigneeName: string;
  dueDate: string;
  status?: DemoTaskStatus;
}

export interface CreateDocumentLinkInput {
  title: string;
  category: DemoDocumentCategory;
  url: string;
  visibility: DemoDocumentLink["visibility"];
}
