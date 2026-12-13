import type { DocumentCategory, DocumentVisibility } from "./domain";

export interface ActivityDocumentDTO {
  readonly id: string;
  readonly workspaceId: string;
  readonly activityId: string;
  readonly activityTitle: string;
  readonly activityPeriod: string | null;
  readonly isActivityArchived: boolean;
  readonly title: string;
  readonly category: DocumentCategory;
  readonly externalUrl: string;
  readonly visibility: DocumentVisibility;
  readonly notes: string;
  readonly canEdit: boolean;
  readonly canDelete: boolean;
  readonly createdByUserId: string;
  readonly creatorName: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DocumentListQuery {
  readonly category?: DocumentCategory;
  readonly activityId?: string;
  readonly q?: string;
}

export interface AdminTemplateItem {
  readonly id: string;
  readonly title: string;
  readonly category: DocumentCategory;
  readonly summary: string;
  readonly recommendedVisibility: DocumentVisibility;
  readonly checklist: readonly string[];
  readonly content: string;
}
