import type { WorkspaceMode, WorkspaceRole } from "./domain";

/**
 * Shared client/server workspace summary DTO.
 * Kept under `src/types/` so client components never import from `src/server/*`.
 */
export interface WorkspaceSummaryDTO {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly mode: WorkspaceMode;
  readonly description: string;
  readonly activePeriod: string | null;
  readonly role: WorkspaceRole;
  readonly canManageSettings: boolean;
  readonly activeMemberCount: number;
  readonly createdByUserId: string;
  readonly creatorName: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}
