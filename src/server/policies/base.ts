import { ForbiddenError, UnauthorizedError } from "@/lib/errors/app-error";
import type { AuthenticatedActor, TenantScope } from "@/types/domain";

/**
 * Foundation authorization guard helpers.
 * Full 6-role domain policies (Admin/ketua organisasi, Ketua panitia,
 * Koordinator divisi, Anggota internal, Panitia eksternal,
 * Ketua panitia independen) will build on these base guards in Phase 1+.
 */

export function requireAuthenticatedActor(
  actor: AuthenticatedActor | null | undefined
): AuthenticatedActor {
  if (!actor || !actor.userId) {
    throw new UnauthorizedError("Authentication required.");
  }
  return actor;
}

export function assertWorkspaceScopeMatch(
  requestedWorkspaceId: string,
  authorizedScope: TenantScope
): void {
  if (!requestedWorkspaceId || requestedWorkspaceId !== authorizedScope.workspaceId) {
    throw new ForbiddenError("Cross-workspace access is prohibited.");
  }
}

export function assertMutableArchiveState(archivedAt: Date | null | undefined): void {
  if (archivedAt != null) {
    throw new ForbiddenError("Archived events are read-only and cannot be modified.");
  }
}
