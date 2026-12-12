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

export const DOCUMENT_CATEGORIES = [
  "proposal",
  "surat",
  "notulen",
  "lpj",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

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
