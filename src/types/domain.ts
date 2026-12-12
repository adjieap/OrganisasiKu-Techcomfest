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

export const WORKSPACE_MODES = ["organization", "independent"] as const;
export type WorkspaceMode = (typeof WORKSPACE_MODES)[number];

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
