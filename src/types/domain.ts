/**
 * Canonical product domain types aligned with PRODUCT.md.
 * Phase 0 defines structural contracts only — full RBAC and business
 * features are implemented in subsequent phases.
 */

export const DOMAIN_ROLES = [
  "admin_ketua_organisasi",
  "ketua_panitia",
  "koordinator_divisi",
  "anggota_internal",
  "panitia_eksternal",
  "ketua_panitia_independen",
] as const;

export type DomainRole = (typeof DOMAIN_ROLES)[number];

/**
 * Workspace-scoped membership roles persisted in `workspace_member.role`.
 * Event-scoped (`ketua_panitia`, `panitia_eksternal`) and division-scoped
 * (`koordinator_divisi`) roles are intentionally excluded from workspace-wide
 * membership and will live in dedicated event/division assignment tables.
 */
export const WORKSPACE_ROLES = [
  "admin_ketua_organisasi",
  "anggota_internal",
  "ketua_panitia_independen",
] as const;

export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

const WORKSPACE_ROLE_SET: ReadonlySet<string> = new Set(WORKSPACE_ROLES);

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return typeof value === "string" && WORKSPACE_ROLE_SET.has(value);
}

export const WORKSPACE_MODES = ["organization", "independent"] as const;
export type WorkspaceMode = (typeof WORKSPACE_MODES)[number];

export const MEMBERSHIP_STATUSES = ["active", "inactive", "revoked"] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const INVITATION_STATUSES = [
  "pending",
  "accepted",
  "revoked",
  "expired",
] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

const INVITATION_STATUS_SET: ReadonlySet<string> = new Set(INVITATION_STATUSES);

export function isInvitationStatus(value: unknown): value is InvitationStatus {
  return typeof value === "string" && INVITATION_STATUS_SET.has(value);
}

/**
 * Canonical activity (`Program Kerja / Kegiatan`) lifecycle statuses.
 * `archived` is irreversible and read-only; `archived_at` is the authoritative
 * archive lock timestamp.
 */
export const ACTIVITY_STATUSES = [
  "planned",
  "active",
  "completed",
  "archived",
] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];

export const EDITABLE_ACTIVITY_STATUSES = [
  "planned",
  "active",
  "completed",
] as const;
export type EditableActivityStatus =
  (typeof EDITABLE_ACTIVITY_STATUSES)[number];

const ACTIVITY_STATUS_SET: ReadonlySet<string> = new Set(ACTIVITY_STATUSES);
const EDITABLE_ACTIVITY_STATUS_SET: ReadonlySet<string> = new Set(
  EDITABLE_ACTIVITY_STATUSES
);

export function isActivityStatus(value: unknown): value is ActivityStatus {
  return typeof value === "string" && ACTIVITY_STATUS_SET.has(value);
}

export function isEditableActivityStatus(
  value: unknown
): value is EditableActivityStatus {
  return typeof value === "string" && EDITABLE_ACTIVITY_STATUS_SET.has(value);
}

/**
 * Canonical task lifecycle statuses (`Task and Monitoring`).
 * `cancelled` tasks are strictly excluded from Event Health denominators.
 * `done` tasks synchronize with a non-null `completed_at` timestamp in PostgreSQL.
 */
export const TASK_STATUSES = [
  "todo",
  "in_progress",
  "done",
  "cancelled",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

const TASK_STATUS_SET: ReadonlySet<string> = new Set(TASK_STATUSES);

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === "string" && TASK_STATUS_SET.has(value);
}

/**
 * ISO 8601 calendar date string (`YYYY-MM-DD`) backed by PostgreSQL `date`
 * columns (`mode: "string"`) to avoid UTC day-shift bugs.
 */
export type IsoDateString = string;

/**
 * Discriminated archive lock state guaranteeing that an archived activity
 * (`archivedAt !== null`) cannot be confused with an editable activity status.
 */
export type ActivityArchiveState =
  | {
      readonly isArchived: false;
      readonly status: EditableActivityStatus;
      readonly archivedAt: null;
      readonly archivedByUserId: null;
    }
  | {
      readonly isArchived: true;
      readonly status: "archived";
      readonly archivedAt: Date;
      readonly archivedByUserId: string | null;
    };

export const DOCUMENT_CATEGORIES = [
  "proposal",
  "surat",
  "notulen",
  "lpj",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

const DOCUMENT_CATEGORY_SET: ReadonlySet<string> = new Set(DOCUMENT_CATEGORIES);

export function isDocumentCategory(value: unknown): value is DocumentCategory {
  return typeof value === "string" && DOCUMENT_CATEGORY_SET.has(value);
}

/**
 * Role-based visibility scopes for Cloud Document links (PRODUCT.md):
 * - `all_committee`: readable by all authorized participants of the event
 *   (admins, internal members, and future event-scoped external committee).
 * - `internal_only`: readable by workspace admins and active `anggota_internal`
 *   (never exposed to `panitia_eksternal`).
 * - `admin_only`: strictly restricted to workspace administrators
 *   (`admin_ketua_organisasi` / `ketua_panitia_independen`).
 */
export const DOCUMENT_VISIBILITIES = [
  "all_committee",
  "internal_only",
  "admin_only",
] as const;
export type DocumentVisibility = (typeof DOCUMENT_VISIBILITIES)[number];

const DOCUMENT_VISIBILITY_SET: ReadonlySet<string> = new Set(
  DOCUMENT_VISIBILITIES
);

export function isDocumentVisibility(
  value: unknown
): value is DocumentVisibility {
  return typeof value === "string" && DOCUMENT_VISIBILITY_SET.has(value);
}

export interface AuthenticatedActor {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
}

export interface TenantScope {
  readonly workspaceId: string;
  readonly eventId?: string;
  readonly divisionId?: string;
}
