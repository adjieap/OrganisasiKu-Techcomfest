import "server-only";
import type { DatabaseClient } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors/app-error";
import {
  isVerifiedAuthorizedContext,
  isVerifiedWritableContext,
  type AnyAuthorizedContext,
  type AnyWritableContext,
  type DivisionAuthorizedContext,
  type EventAuthorizedContext,
  type WorkspaceAuthorizedContext,
  type WorkspaceMemberContext,
  type WritableDivisionContext,
  type WritableEventContext,
  type WritableWorkspaceContext,
} from "@/server/policies/base";

/**
 * Base repository context requiring a policy-verified authorization context.
 * Rejects forged plain objects, raw user IDs, or unverified workspace/event IDs
 * at both compile time and runtime.
 */
export interface ScopedRepositoryContext<
  TAuth extends AnyAuthorizedContext = AnyAuthorizedContext,
> {
  readonly db: DatabaseClient;
  readonly auth: TAuth;
}

export type WorkspaceRepositoryContext =
  ScopedRepositoryContext<WorkspaceAuthorizedContext>;
export type WorkspaceMemberRepositoryContext =
  ScopedRepositoryContext<WorkspaceMemberContext>;
export type WritableWorkspaceRepositoryContext =
  ScopedRepositoryContext<WritableWorkspaceContext>;
export type EventRepositoryContext =
  ScopedRepositoryContext<EventAuthorizedContext>;
export type WritableEventRepositoryContext =
  ScopedRepositoryContext<WritableEventContext>;
export type DivisionRepositoryContext =
  ScopedRepositoryContext<DivisionAuthorizedContext>;
export type WritableDivisionRepositoryContext =
  ScopedRepositoryContext<WritableDivisionContext>;

export function assertVerifiedRepositoryContext<TAuth extends AnyAuthorizedContext>(
  context: Partial<ScopedRepositoryContext<TAuth>>,
  expectedKind?: TAuth["kind"]
): asserts context is ScopedRepositoryContext<TAuth> {
  if (!context.db) {
    throw new ForbiddenError(
      "Repository access requires a validated server database client."
    );
  }
  if (!isVerifiedAuthorizedContext(context.auth)) {
    throw new ForbiddenError(
      "Repository access requires a policy-verified authorization context."
    );
  }
  if (expectedKind && context.auth.kind !== expectedKind) {
    throw new ForbiddenError(
      `Repository requires a verified ${expectedKind} authorization context.`
    );
  }
}

/**
 * Enforces that repository write operations carry a context issued by a
 * writable-context validator (`WRITABLE_CONTEXT_SEAL`), matching the expected
 * resource kind, with an eligible write role and non-archived state.
 */
export function assertWritableRepositoryContext<
  TAuth extends AnyWritableContext = AnyWritableContext,
>(
  context: Partial<ScopedRepositoryContext<TAuth>>,
  expectedKind?: TAuth["kind"]
): asserts context is ScopedRepositoryContext<TAuth> {
  assertVerifiedRepositoryContext<TAuth>(context, expectedKind);
  if (!isVerifiedWritableContext(context.auth)) {
    throw new ForbiddenError(
      "Repository write rejected: a verified writable context with eligible role and non-archived state is required."
    );
  }
}
