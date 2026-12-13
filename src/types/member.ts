import type {
  InvitationStatus,
  MembershipStatus,
  WorkspaceMode,
  WorkspaceRole,
} from "./domain";

/**
 * Shared client/server DTO for a workspace member row.
 */
export interface WorkspaceMemberDTO {
  readonly id: string;
  readonly workspaceId: string;
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly role: WorkspaceRole;
  readonly status: MembershipStatus;
  readonly invitedByUserId: string | null;
  readonly invitedByName: string | null;
  readonly isCurrentUser: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Shared client/server DTO for a workspace invitation record.
 * Never exposes `tokenHash` or raw plaintext tokens after creation.
 */
export interface WorkspaceInvitationDTO {
  readonly id: string;
  readonly workspaceId: string;
  readonly email: string;
  readonly role: WorkspaceRole;
  readonly status: InvitationStatus;
  readonly isExpired: boolean;
  readonly invitedByUserId: string;
  readonly invitedByName: string;
  readonly acceptedByUserId: string | null;
  readonly expiresAt: string;
  readonly acceptedAt: string | null;
  readonly revokedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type InvitationEmailDeliveryStatus =
  | "sent"
  | "skipped_unconfigured"
  | "failed";

/**
 * Returned ONLY once when creating a new workspace invitation so the admin can
 * copy and share the single-use invite link immediately.
 */
export interface CreatedInvitationResultDTO {
  readonly invitation: WorkspaceInvitationDTO;
  readonly invitePath: string;
  readonly emailDelivery: InvitationEmailDeliveryStatus;
}

/**
 * Safe public/authenticated preview for `/undangan/[token]`.
 * Masks email when caller is unauthenticated so raw addresses cannot be
 * harvested, while telling authenticated callers whether their email matches.
 */
export interface InvitationPreviewDTO {
  readonly status: InvitationStatus;
  readonly isExpired: boolean;
  readonly canAccept: boolean;
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly workspaceSlug: string;
  readonly workspaceMode: WorkspaceMode;
  readonly role: WorkspaceRole;
  readonly inviterName: string;
  readonly maskedEmail: string;
  readonly emailMatchesCurrentUser: boolean | null;
  readonly expiresAt: string;
}

export interface AcceptedInvitationResultDTO {
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly workspaceSlug: string;
  readonly role: WorkspaceRole;
  readonly membershipId: string;
}
