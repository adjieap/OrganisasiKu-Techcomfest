import "server-only";
import type { DatabaseClient } from "@/lib/db";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors/app-error";
import type { AuthenticatedActor, TenantScope } from "@/types/domain";

/**
 * Base contract for all future tenant-scoped repositories.
 * Feature services must pass an authenticated actor and explicit tenant scope;
 * presentation components must never import repositories directly.
 */
export interface ScopedRepositoryContext {
  readonly db: DatabaseClient;
  readonly actor: AuthenticatedActor;
  readonly scope: TenantScope;
}

export function assertScopedRepositoryContext(
  context: Partial<ScopedRepositoryContext>
): asserts context is ScopedRepositoryContext {
  if (!context.actor?.userId) {
    throw new UnauthorizedError("Repository access requires an authenticated actor.");
  }
  if (!context.scope?.workspaceId) {
    throw new ForbiddenError("Repository access requires an explicit workspace scope.");
  }
  if (!context.db) {
    throw new ForbiddenError("Repository access requires a validated server database client.");
  }
}
