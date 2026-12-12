import "server-only";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors/app-error";
import {
  isWorkspaceRole,
  type AuthenticatedActor,
  type DomainRole,
  type WorkspaceMode,
  type WorkspaceRole,
} from "@/types/domain";

/**
 * IMPORTANT ARCHITECTURAL BOUNDARY (Phase 0.1 Pure Policy Evaluators):
 *
 * The functions in this module are pure in-memory policy evaluators and context
 * sealers. They are NOT database-backed authorization boundaries by themselves
 * because Phase 1 domain tables do not exist yet.
 *
 * In Phase 1+:
 * - Routes, Server Actions, and repositories MUST NEVER pass caller-supplied
 *   membership arrays, event records, or role strings as authoritative evidence.
 * - Database-backed async authorizers must load the authenticated actor from
 *   `requireServerSession()` and load membership/resource records directly from
 *   PostgreSQL before invoking these evaluators.
 */

/**
 * Private runtime symbols sealing policy-issued authorization contexts.
 * Read-only and writable contexts use distinct seals so a read-only event or
 * division context can never pass write-repository checks at runtime.
 */
const AUTHORIZED_CONTEXT_SEAL: unique symbol = Symbol("organisasiku.authorized");
const WRITABLE_CONTEXT_SEAL: unique symbol = Symbol("organisasiku.writable");

export type WorkspaceAdminRole =
  | "admin_ketua_organisasi"
  | "ketua_panitia_independen";

const ROLE_PRECEDENCE: Readonly<Record<DomainRole, number>> = {
  admin_ketua_organisasi: 60,
  ketua_panitia_independen: 60,
  ketua_panitia: 40,
  koordinator_divisi: 30,
  anggota_internal: 20,
  panitia_eksternal: 10,
};

const EVENT_WRITABLE_ROLES: ReadonlySet<DomainRole> = new Set([
  "admin_ketua_organisasi",
  "ketua_panitia_independen",
  "ketua_panitia",
]);

const DIVISION_WRITABLE_ROLES: ReadonlySet<DomainRole> = new Set([
  "admin_ketua_organisasi",
  "ketua_panitia_independen",
  "ketua_panitia",
  "koordinator_divisi",
]);

export interface WorkspaceMembershipRecord {
  readonly userId: string;
  readonly workspaceId: string;
  readonly workspaceMode: WorkspaceMode;
  readonly role: DomainRole;
  readonly eventId?: string;
  readonly divisionId?: string;
}

export interface EventResourceRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly archivedAt: Date | null;
}

export interface DivisionResourceRecord {
  readonly id: string;
  readonly eventId: string;
  readonly workspaceId: string;
}

interface SealedContext {
  readonly [AUTHORIZED_CONTEXT_SEAL]: true;
}

interface SealedWritableContext extends SealedContext {
  readonly [WRITABLE_CONTEXT_SEAL]: true;
}

export interface WorkspaceAuthorizedContext extends SealedContext {
  readonly kind: "workspace";
  readonly actor: AuthenticatedActor;
  readonly workspaceId: string;
  readonly workspaceMode: WorkspaceMode;
  readonly role: WorkspaceAdminRole;
}

export interface WritableWorkspaceContext
  extends WorkspaceAuthorizedContext,
    SealedWritableContext {}

export interface WorkspaceMemberContext extends SealedContext {
  readonly kind: "workspace_member";
  readonly actor: AuthenticatedActor;
  readonly workspaceId: string;
  readonly workspaceMode: WorkspaceMode;
  readonly role: WorkspaceRole;
  readonly canManageSettings: boolean;
}

export interface EventAuthorizedContext extends SealedContext {
  readonly kind: "event";
  readonly actor: AuthenticatedActor;
  readonly workspaceId: string;
  readonly eventId: string;
  readonly role: DomainRole;
  readonly isExternal: boolean;
  readonly canAccessOrgArchive: boolean;
  readonly isArchived: boolean;
}

export interface WritableEventContext
  extends EventAuthorizedContext,
    SealedWritableContext {
  readonly isArchived: false;
}

export interface DivisionAuthorizedContext extends SealedContext {
  readonly kind: "division";
  readonly actor: AuthenticatedActor;
  readonly workspaceId: string;
  readonly eventId: string;
  readonly divisionId: string;
  readonly role: DomainRole;
  readonly isArchived: boolean;
}

export interface WritableDivisionContext
  extends DivisionAuthorizedContext,
    SealedWritableContext {
  readonly isArchived: false;
}

export type AnyAuthorizedContext =
  | WorkspaceAuthorizedContext
  | WorkspaceMemberContext
  | EventAuthorizedContext
  | DivisionAuthorizedContext;

export type AnyWritableContext =
  | WritableWorkspaceContext
  | WritableEventContext
  | WritableDivisionContext;

export interface EventPolicyOptions {
  /**
   * Deferred product decision: whether `anggota_internal` can read unassigned
   * organization events/archives. Defaults to `false` (strict assigned-event access)
   * until explicitly decided by the product owner.
   */
  readonly allowOrgWideInternalRead?: boolean;
}

export interface RoleGrantPolicyOptions {
  /**
   * Deferred product decision: whether `ketua_panitia` can invite committee roles
   * by default or requires an admin workspace policy toggle. Defaults to `false`
   * until explicitly decided by the product owner.
   */
  readonly ketuaPanitiaCanInvite?: boolean;
}

function assertConsistentWorkspaceMemberships(
  memberships: readonly WorkspaceMembershipRecord[]
): void {
  if (memberships.length === 0) return;

  const modes = new Set(memberships.map((m) => m.workspaceMode));
  if (modes.size > 1) {
    throw new ForbiddenError(
      "Ambiguous workspace membership records: conflicting workspace modes."
    );
  }

  for (const m of memberships) {
    if (
      m.workspaceMode === "organization" &&
      m.role === "ketua_panitia_independen"
    ) {
      throw new ForbiddenError(
        "Incompatible role: ketua_panitia_independen cannot exist in an organization workspace."
      );
    }
    if (
      m.workspaceMode === "independent" &&
      m.role === "admin_ketua_organisasi"
    ) {
      throw new ForbiddenError(
        "Incompatible role: admin_ketua_organisasi cannot exist in an independent workspace."
      );
    }
  }

  const hasExternal = memberships.some((m) => m.role === "panitia_eksternal");
  const hasInternal = memberships.some((m) => m.role !== "panitia_eksternal");
  if (hasExternal && hasInternal) {
    throw new ForbiddenError(
      "Ambiguous membership state: user cannot simultaneously hold internal and external committee roles in the same workspace."
    );
  }
}

function selectHighestPrivilegeMembership(
  candidates: readonly WorkspaceMembershipRecord[]
): WorkspaceMembershipRecord | undefined {
  if (candidates.length === 0) return undefined;
  return [...candidates].sort(
    (a, b) => ROLE_PRECEDENCE[b.role] - ROLE_PRECEDENCE[a.role]
  )[0];
}

export function isVerifiedAuthorizedContext(
  value: unknown
): value is AnyAuthorizedContext {
  if (!value || typeof value !== "object") return false;
  return (value as Partial<SealedContext>)[AUTHORIZED_CONTEXT_SEAL] === true;
}

export function isWorkspaceRoleCompatibleWithMode(
  role: WorkspaceRole,
  workspaceMode: WorkspaceMode
): boolean {
  if (workspaceMode === "organization") {
    return role === "admin_ketua_organisasi" || role === "anggota_internal";
  }
  return role === "ketua_panitia_independen" || role === "anggota_internal";
}

export function canUpdateWorkspaceSettings(
  role: DomainRole,
  workspaceMode: WorkspaceMode
): boolean {
  if (workspaceMode === "organization") {
    return role === "admin_ketua_organisasi";
  }
  return role === "ketua_panitia_independen";
}

export function isVerifiedWritableContext(
  value: unknown
): value is AnyWritableContext {
  if (!isVerifiedAuthorizedContext(value)) return false;
  if (
    (value as Partial<SealedWritableContext>)[WRITABLE_CONTEXT_SEAL] !== true
  ) {
    return false;
  }
  if (value.kind === "workspace") {
    return canUpdateWorkspaceSettings(value.role, value.workspaceMode);
  }
  if (value.kind === "event") {
    return !value.isArchived && EVENT_WRITABLE_ROLES.has(value.role);
  }
  if (value.kind === "division") {
    return !value.isArchived && DIVISION_WRITABLE_ROLES.has(value.role);
  }
  return false;
}

export function requireAuthenticatedActor(
  actor: AuthenticatedActor | null | undefined
): AuthenticatedActor {
  if (!actor || !actor.userId.trim()) {
    throw new UnauthorizedError("Authentication required.");
  }
  return actor;
}

/**
 * Pure policy evaluator for workspace-level governance access.
 * Strictly permits `admin_ketua_organisasi` (organization mode) or
 * `ketua_panitia_independen` (independent mode). Fails closed on ambiguous or
 * incompatible workspace memberships.
 */
export function resolveWorkspaceAuthorizedContext(params: {
  actor: AuthenticatedActor | null | undefined;
  workspaceId: string;
  workspaceMode: WorkspaceMode;
  memberships: readonly WorkspaceMembershipRecord[];
}): WorkspaceAuthorizedContext {
  const actor = requireAuthenticatedActor(params.actor);
  if (!params.workspaceId.trim()) {
    throw new ForbiddenError("A valid workspace scope is required.");
  }

  const userWorkspaceMemberships = params.memberships.filter(
    (m) => m.userId === actor.userId && m.workspaceId === params.workspaceId
  );
  assertConsistentWorkspaceMemberships(userWorkspaceMemberships);

  const requiredRole: WorkspaceAdminRole =
    params.workspaceMode === "organization"
      ? "admin_ketua_organisasi"
      : "ketua_panitia_independen";

  const match = userWorkspaceMemberships.find(
    (m) => m.workspaceMode === params.workspaceMode && m.role === requiredRole
  );

  if (!match) {
    throw new ForbiddenError(
      "Workspace administrative privileges are required for this action."
    );
  }

  return Object.freeze({
    [AUTHORIZED_CONTEXT_SEAL]: true as const,
    kind: "workspace" as const,
    actor,
    workspaceId: params.workspaceId,
    workspaceMode: params.workspaceMode,
    role: requiredRole,
  });
}

/**
 * Pure policy evaluator for active workspace-member read access (e.g. viewing
 * workspace overview and switching into an accessible workspace).
 * Must only be invoked by database-backed authorizers using PostgreSQL records.
 */
export function resolveWorkspaceMemberContext(params: {
  actor: AuthenticatedActor | null | undefined;
  workspaceId: string;
  workspaceMode: WorkspaceMode;
  role: WorkspaceRole | DomainRole;
  membershipStatus: "active" | "inactive" | "revoked";
}): WorkspaceMemberContext {
  const actor = requireAuthenticatedActor(params.actor);
  if (!params.workspaceId.trim()) {
    throw new ForbiddenError("A valid workspace scope is required.");
  }
  if (params.membershipStatus !== "active") {
    throw new ForbiddenError("Workspace membership is not active.");
  }
  if (!isWorkspaceRole(params.role)) {
    throw new ForbiddenError(
      "Event- or division-scoped roles cannot grant workspace-level membership access."
    );
  }
  if (!isWorkspaceRoleCompatibleWithMode(params.role, params.workspaceMode)) {
    throw new ForbiddenError(
      "Workspace membership role is incompatible with the workspace mode."
    );
  }

  return Object.freeze({
    [AUTHORIZED_CONTEXT_SEAL]: true as const,
    kind: "workspace_member" as const,
    actor,
    workspaceId: params.workspaceId,
    workspaceMode: params.workspaceMode,
    role: params.role,
    canManageSettings: canUpdateWorkspaceSettings(
      params.role,
      params.workspaceMode
    ),
  });
}

/**
 * Issues a distinctly sealed `WritableWorkspaceContext` only for verified
 * workspace administrative contexts permitted to update workspace settings.
 */
export function requireWritableWorkspaceContext(
  context: WorkspaceAuthorizedContext
): WritableWorkspaceContext {
  if (!isVerifiedAuthorizedContext(context) || context.kind !== "workspace") {
    throw new ForbiddenError(
      "A verified workspace administrative authorization context is required."
    );
  }
  if (!canUpdateWorkspaceSettings(context.role, context.workspaceMode)) {
    throw new ForbiddenError(
      "Insufficient workspace privileges to modify workspace settings."
    );
  }
  return Object.freeze({
    ...context,
    [AUTHORIZED_CONTEXT_SEAL]: true as const,
    [WRITABLE_CONTEXT_SEAL]: true as const,
  });
}

/**
 * Pure policy evaluator for event-scoped access.
 * Uses deterministic role precedence and fails closed on ambiguous memberships.
 */
export function resolveEventAuthorizedContext(params: {
  actor: AuthenticatedActor | null | undefined;
  event: EventResourceRecord;
  memberships: readonly WorkspaceMembershipRecord[];
  options?: EventPolicyOptions;
}): EventAuthorizedContext {
  const actor = requireAuthenticatedActor(params.actor);
  const { event } = params;
  const allowOrgWideInternalRead =
    params.options?.allowOrgWideInternalRead ?? false;

  const userWorkspaceMemberships = params.memberships.filter(
    (m) => m.userId === actor.userId && m.workspaceId === event.workspaceId
  );

  if (userWorkspaceMemberships.length === 0) {
    throw new ForbiddenError("Cross-workspace event access is prohibited.");
  }

  assertConsistentWorkspaceMemberships(userWorkspaceMemberships);

  const workspaceAdmin = selectHighestPrivilegeMembership(
    userWorkspaceMemberships.filter(
      (m) =>
        m.role === "admin_ketua_organisasi" ||
        m.role === "ketua_panitia_independen"
    )
  );
  if (workspaceAdmin) {
    return Object.freeze({
      [AUTHORIZED_CONTEXT_SEAL]: true as const,
      kind: "event" as const,
      actor,
      workspaceId: event.workspaceId,
      eventId: event.id,
      role: workspaceAdmin.role,
      isExternal: false,
      canAccessOrgArchive: true,
      isArchived: event.archivedAt !== null,
    });
  }

  const assignedMatch = selectHighestPrivilegeMembership(
    userWorkspaceMemberships.filter((m) => m.eventId === event.id)
  );
  if (assignedMatch) {
    const isExternal = assignedMatch.role === "panitia_eksternal";
    return Object.freeze({
      [AUTHORIZED_CONTEXT_SEAL]: true as const,
      kind: "event" as const,
      actor,
      workspaceId: event.workspaceId,
      eventId: event.id,
      role: assignedMatch.role,
      isExternal,
      canAccessOrgArchive: !isExternal && allowOrgWideInternalRead,
      isArchived: event.archivedAt !== null,
    });
  }

  if (allowOrgWideInternalRead) {
    const internalMember = userWorkspaceMemberships.find(
      (m) => m.role === "anggota_internal"
    );
    if (internalMember) {
      return Object.freeze({
        [AUTHORIZED_CONTEXT_SEAL]: true as const,
        kind: "event" as const,
        actor,
        workspaceId: event.workspaceId,
        eventId: event.id,
        role: internalMember.role,
        isExternal: false,
        canAccessOrgArchive: true,
        isArchived: event.archivedAt !== null,
      });
    }
  }

  throw new ForbiddenError(
    "You are not assigned to this event and cannot access it."
  );
}

/**
 * Issues a distinctly sealed `WritableEventContext` only when the verified
 * event context is unarchived and holds an event-writable role.
 */
export function requireWritableEventContext(
  context: EventAuthorizedContext
): WritableEventContext {
  if (!isVerifiedAuthorizedContext(context) || context.kind !== "event") {
    throw new ForbiddenError("A verified event authorization context is required.");
  }
  if (context.isArchived) {
    throw new ForbiddenError("Archived events are read-only and cannot be modified.");
  }
  if (!EVENT_WRITABLE_ROLES.has(context.role)) {
    throw new ForbiddenError(
      "Insufficient event-level privileges to modify this event."
    );
  }
  return Object.freeze({
    ...context,
    [AUTHORIZED_CONTEXT_SEAL]: true as const,
    [WRITABLE_CONTEXT_SEAL]: true as const,
    isArchived: false as const,
  });
}

/**
 * Pure policy evaluator for division-scoped management access.
 * Uses deterministic role precedence and fails closed on ambiguous memberships.
 */
export function resolveDivisionAuthorizedContext(params: {
  actor: AuthenticatedActor | null | undefined;
  event: EventResourceRecord;
  division: DivisionResourceRecord;
  memberships: readonly WorkspaceMembershipRecord[];
}): DivisionAuthorizedContext {
  const actor = requireAuthenticatedActor(params.actor);
  const { event, division } = params;

  if (
    division.eventId !== event.id ||
    division.workspaceId !== event.workspaceId
  ) {
    throw new ForbiddenError(
      "Division does not belong to the requested event and workspace."
    );
  }

  const userWorkspaceMemberships = params.memberships.filter(
    (m) => m.userId === actor.userId && m.workspaceId === event.workspaceId
  );
  assertConsistentWorkspaceMemberships(userWorkspaceMemberships);

  const eventLeader = selectHighestPrivilegeMembership(
    userWorkspaceMemberships.filter(
      (m) =>
        m.role === "admin_ketua_organisasi" ||
        m.role === "ketua_panitia_independen" ||
        (m.role === "ketua_panitia" && m.eventId === event.id)
    )
  );
  if (eventLeader) {
    return Object.freeze({
      [AUTHORIZED_CONTEXT_SEAL]: true as const,
      kind: "division" as const,
      actor,
      workspaceId: event.workspaceId,
      eventId: event.id,
      divisionId: division.id,
      role: eventLeader.role,
      isArchived: event.archivedAt !== null,
    });
  }

  const divisionCoordinator = userWorkspaceMemberships.find(
    (m) =>
      m.role === "koordinator_divisi" &&
      m.eventId === event.id &&
      m.divisionId === division.id
  );
  if (divisionCoordinator) {
    return Object.freeze({
      [AUTHORIZED_CONTEXT_SEAL]: true as const,
      kind: "division" as const,
      actor,
      workspaceId: event.workspaceId,
      eventId: event.id,
      divisionId: division.id,
      role: divisionCoordinator.role,
      isArchived: event.archivedAt !== null,
    });
  }

  throw new ForbiddenError(
    "You do not have management access to this division."
  );
}

/**
 * Issues a distinctly sealed `WritableDivisionContext` only when the verified
 * division context is unarchived and holds a division-writable role.
 */
export function requireWritableDivisionContext(
  context: DivisionAuthorizedContext
): WritableDivisionContext {
  if (!isVerifiedAuthorizedContext(context) || context.kind !== "division") {
    throw new ForbiddenError("A verified division authorization context is required.");
  }
  if (context.isArchived) {
    throw new ForbiddenError("Archived events are read-only and cannot be modified.");
  }
  if (!DIVISION_WRITABLE_ROLES.has(context.role)) {
    throw new ForbiddenError(
      "Insufficient division-level privileges to modify this division."
    );
  }
  return Object.freeze({
    ...context,
    [AUTHORIZED_CONTEXT_SEAL]: true as const,
    [WRITABLE_CONTEXT_SEAL]: true as const,
    isArchived: false as const,
  });
}

/**
 * Prevents self-elevation and enforces workspace-mode & role-grant boundaries.
 * Deferred `ketuaPanitiaCanInvite` policy stays fail-closed (`false`) by default.
 */
export function assertCanGrantRole(params: {
  grantor: WorkspaceAuthorizedContext | EventAuthorizedContext;
  targetUserId: string;
  targetRole: DomainRole;
  options?: RoleGrantPolicyOptions;
}): void {
  const { grantor, targetUserId, targetRole } = params;
  if (!isVerifiedAuthorizedContext(grantor)) {
    throw new ForbiddenError(
      "A verified authorization context is required to grant roles."
    );
  }
  if (!targetUserId.trim() || grantor.actor.userId === targetUserId) {
    throw new ForbiddenError("Users cannot self-assign or elevate their own role.");
  }

  if (grantor.kind === "workspace") {
    if (
      grantor.workspaceMode === "organization" &&
      targetRole === "ketua_panitia_independen"
    ) {
      throw new ForbiddenError(
        "Independent committee chair roles cannot be granted inside an organization workspace."
      );
    }
    if (
      grantor.workspaceMode === "independent" &&
      targetRole === "admin_ketua_organisasi"
    ) {
      throw new ForbiddenError(
        "Organization admin roles cannot be granted inside an independent committee workspace."
      );
    }
    return;
  }

  // Event-scoped grantor (`ketua_panitia`)
  if (grantor.isArchived) {
    throw new ForbiddenError("Cannot grant roles on an archived event.");
  }
  if (grantor.role !== "ketua_panitia") {
    throw new ForbiddenError(
      "Only authorized administrators or permitted committee chairs may grant roles."
    );
  }
  if (!params.options?.ketuaPanitiaCanInvite) {
    throw new ForbiddenError(
      "Committee chair invitations require explicit workspace admin policy enablement."
    );
  }
  const chairGrantableRoles: readonly DomainRole[] = [
    "koordinator_divisi",
    "anggota_internal",
    "panitia_eksternal",
  ];
  if (!chairGrantableRoles.includes(targetRole)) {
    throw new ForbiddenError(
      "Committee chairs cannot grant workspace-level or chair-level roles."
    );
  }
}
