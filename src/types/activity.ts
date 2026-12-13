import type { ActivityStatus, IsoDateString } from "./domain";
import type { ActivityHealthSummaryDTO } from "./task";

/**
 * Shared client/server Activity (`Program Kerja / Kegiatan`) summary DTO.
 * Kept under `src/types/` so client components never import from `src/server/*`.
 */
export interface ActivitySummaryDTO {
  readonly id: string;
  readonly workspaceId: string;
  readonly title: string;
  readonly description: string;
  readonly period: string | null;
  readonly location: string | null;
  readonly chairName: string;
  readonly status: ActivityStatus;
  readonly startDate: IsoDateString;
  readonly endDate: IsoDateString;
  readonly isArchived: boolean;
  readonly archivedAt: string | null;
  readonly archivedByUserId: string | null;
  readonly canEdit: boolean;
  readonly canArchive: boolean;
  readonly divisionCount?: number;
  readonly documentCount?: number;
  readonly health?: ActivityHealthSummaryDTO;
  readonly createdByUserId: string;
  readonly creatorName: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ActivityListQuery {
  readonly status?: ActivityStatus;
  readonly period?: string;
  readonly q?: string;
}
