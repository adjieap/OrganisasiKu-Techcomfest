import "server-only";
import {
  getServerSession,
  requireServerSession,
  type ServerSessionResult,
} from "@/lib/auth/session";
import { getDb, type DatabaseClient } from "@/lib/db";
import { createResendTransportFromEnv } from "@/lib/email/resend-transport";
import type { EmailTransport } from "@/lib/email/types";
import { ValidationError } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import {
  createWorkspaceInvitationSchema,
  invitationTokenSchema,
  updateWorkspaceMemberSchema,
} from "@/lib/validation/member";
import {
  authorizeWorkspaceAdminWrite,
  authorizeWorkspaceRead,
  type WorkspaceAuthorizerDeps,
} from "@/server/policies/workspace-auth";
import {
  acceptInvitationByToken,
  createInvitationByAuthorizedContext,
  getInvitationPreviewByToken,
  listInvitationsByAuthorizedContext,
  listMembersByAuthorizedContext,
  revokeInvitationByAuthorizedContext,
  updateMemberByAuthorizedContext,
} from "@/server/repositories/member.repository";
import type { WorkspaceRole } from "@/types/domain";
import type {
  AcceptedInvitationResultDTO,
  CreatedInvitationResultDTO,
  InvitationEmailDeliveryStatus,
  InvitationPreviewDTO,
  WorkspaceInvitationDTO,
  WorkspaceMemberDTO,
} from "@/types/member";

export interface OptionalEmailDeliveryDeps {
  readonly createTransport?: () => {
    transport: EmailTransport;
    defaultFrom: string;
  };
  readonly appBaseUrl?: string;
}

export interface MemberServiceDeps extends WorkspaceAuthorizerDeps {
  readonly getOptionalSession?: () => Promise<ServerSessionResult | null>;
  readonly email?: OptionalEmailDeliveryDeps;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatWorkspaceRoleIndonesian(role: WorkspaceRole): string {
  switch (role) {
    case "admin_ketua_organisasi":
      return "Admin / Ketua Organisasi";
    case "ketua_panitia_independen":
      return "Ketua Panitia Independen";
    case "anggota_internal":
      return "Anggota Internal";
  }
}

function resolveAppBaseUrl(override?: string): string | null {
  const candidate = (override ?? process.env.BETTER_AUTH_URL ?? "").trim();
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

async function tryDeliverInvitationEmail(params: {
  recipientEmail: string;
  workspaceName: string;
  inviterName: string;
  role: WorkspaceRole;
  invitePath: string;
  expiresAtIso: string;
  emailDeps?: OptionalEmailDeliveryDeps;
}): Promise<InvitationEmailDeliveryStatus> {
  // Never attempt real network email delivery during automated tests unless a
  // custom transport factory is explicitly injected.
  if (process.env.NODE_ENV === "test" && !params.emailDeps?.createTransport) {
    return "skipped_unconfigured";
  }

  let transportConfig: { transport: EmailTransport; defaultFrom: string };
  try {
    transportConfig = (
      params.emailDeps?.createTransport ?? createResendTransportFromEnv
    )();
  } catch {
    // Email credentials are optional in MVP; admins always receive the
    // shareable one-time invite link immediately.
    return "skipped_unconfigured";
  }

  const baseUrl = resolveAppBaseUrl(params.emailDeps?.appBaseUrl);
  const inviteUrl = baseUrl ? `${baseUrl}${params.invitePath}` : params.invitePath;
  const roleLabel = formatWorkspaceRoleIndonesian(params.role);
  const safeWorkspace = escapeHtml(params.workspaceName);
  const safeInviter = escapeHtml(params.inviterName);
  const safeRole = escapeHtml(roleLabel);
  const safeUrl = escapeHtml(inviteUrl);

  try {
    await transportConfig.transport.send({
      purpose: "workspace_invitation",
      from: transportConfig.defaultFrom,
      to: [params.recipientEmail],
      subject: `Undangan Bergabung ke ${params.workspaceName} — OrganisasiKu`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #10281f; line-height: 1.6; max-width: 560px; margin: 0 auto;">
          <h2 style="color: #15543d; margin-bottom: 12px;">Undangan Ruang Kerja OrganisasiKu</h2>
          <p><strong>${safeInviter}</strong> mengundang Anda untuk bergabung ke ruang kerja <strong>${safeWorkspace}</strong> sebagai <strong>${safeRole}</strong>.</p>
          <p style="margin: 24px 0;">
            <a href="${safeUrl}" style="display: inline-block; background-color: #15543d; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
              Buka Tautan Undangan
            </a>
          </p>
          <p style="font-size: 13px; color: #52665e;">
            Tautan ini hanya berlaku satu kali untuk alamat email ini dan berakhir pada ${escapeHtml(params.expiresAtIso)}.
          </p>
          <p style="font-size: 12px; color: #6c7d76; word-break: break-all;">
            Jika tombol tidak berfungsi, salin tautan berikut: ${safeUrl}
          </p>
        </div>
      `.trim(),
      text: [
        `Undangan Ruang Kerja OrganisasiKu`,
        ``,
        `${params.inviterName} mengundang Anda untuk bergabung ke ruang kerja ${params.workspaceName} sebagai ${roleLabel}.`,
        ``,
        `Buka tautan berikut untuk menerima undangan:`,
        inviteUrl,
        ``,
        `Tautan berlaku satu kali untuk alamat email ini dan berakhir pada ${params.expiresAtIso}.`,
      ].join("\n"),
    });
    return "sent";
  } catch (error) {
    logServerError("member.invitation.email.failed", error, {
      workspaceName: params.workspaceName,
      role: params.role,
    });
    return "failed";
  }
}

/**
 * Lists workspace members. Active members of the workspace may read the
 * directory (admin sees all statuses; internal non-admin sees active members).
 */
export async function listWorkspaceMembers(
  workspaceId: string,
  deps: MemberServiceDeps = {}
): Promise<WorkspaceMemberDTO[]> {
  const ctx = await authorizeWorkspaceRead(workspaceId, deps);
  return listMembersByAuthorizedContext(ctx);
}

/**
 * Updates a workspace member's role or status.
 * Authorizes admin write access BEFORE validating the request payload so
 * unauthorized callers always receive 403 ForbiddenError.
 */
export async function updateWorkspaceMember(
  workspaceId: string,
  memberId: string,
  rawInput: unknown,
  deps: MemberServiceDeps = {}
): Promise<WorkspaceMemberDTO> {
  const ctx = await authorizeWorkspaceAdminWrite(workspaceId, deps);

  const normalizedMemberId = memberId.trim();
  if (!normalizedMemberId) {
    throw new ValidationError("ID anggota tidak valid.");
  }

  const parsed = updateWorkspaceMemberSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstMessage =
      parsed.error.issues[0]?.message ?? "Data pembaruan anggota tidak valid.";
    throw new ValidationError(firstMessage);
  }

  return updateMemberByAuthorizedContext(ctx, normalizedMemberId, parsed.data);
}

/**
 * Lists workspace invitations (workspace admins only).
 */
export async function listWorkspaceInvitations(
  workspaceId: string,
  deps: MemberServiceDeps = {}
): Promise<WorkspaceInvitationDTO[]> {
  const ctx = await authorizeWorkspaceAdminWrite(workspaceId, deps);
  return listInvitationsByAuthorizedContext(ctx);
}

/**
 * Creates a single-use, email-bound invitation and optionally attempts
 * best-effort Resend email delivery. Always returns the one-time `invitePath`
 * so admins can share it immediately via WhatsApp/Telegram/email.
 */
export async function createWorkspaceInvitation(
  workspaceId: string,
  rawInput: unknown,
  deps: MemberServiceDeps = {}
): Promise<CreatedInvitationResultDTO> {
  const ctx = await authorizeWorkspaceAdminWrite(workspaceId, deps);

  const parsed = createWorkspaceInvitationSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstMessage =
      parsed.error.issues[0]?.message ?? "Data undangan anggota tidak valid.";
    throw new ValidationError(firstMessage);
  }

  const created = await createInvitationByAuthorizedContext(ctx, parsed.data);
  const invitePath = `/undangan/${created.rawToken}`;

  const emailDelivery = await tryDeliverInvitationEmail({
    recipientEmail: created.invitation.email,
    workspaceName: created.workspaceName,
    inviterName: ctx.auth.actor.name,
    role: created.invitation.role,
    invitePath,
    expiresAtIso: created.invitation.expiresAt,
    emailDeps: deps.email,
  });

  return {
    invitation: created.invitation,
    invitePath,
    emailDelivery,
  };
}

/**
 * Atomically revokes a pending workspace invitation (workspace admins only).
 */
export async function revokeWorkspaceInvitation(
  workspaceId: string,
  invitationId: string,
  deps: MemberServiceDeps = {}
): Promise<WorkspaceInvitationDTO> {
  const ctx = await authorizeWorkspaceAdminWrite(workspaceId, deps);

  const normalizedInvitationId = invitationId.trim();
  if (!normalizedInvitationId) {
    throw new ValidationError("ID undangan tidak valid.");
  }

  return revokeInvitationByAuthorizedContext(ctx, normalizedInvitationId);
}

/**
 * Returns safe preview metadata for an invitation link (`/undangan/[token]`).
 * Works both for unauthenticated visitors and authenticated users.
 */
export async function previewWorkspaceInvitation(
  rawToken: string,
  deps: MemberServiceDeps = {}
): Promise<InvitationPreviewDTO> {
  const parsed = invitationTokenSchema.safeParse(rawToken);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Tautan undangan tidak valid."
    );
  }

  const session = await (deps.getOptionalSession ?? getServerSession)();
  const db: DatabaseClient = (deps.getDatabase ?? getDb)();
  return getInvitationPreviewByToken(db, parsed.data, session?.actor ?? null);
}

/**
 * Accepts a pending invitation for the currently signed-in user.
 * Requires authentication BEFORE validating the token so unauthenticated
 * requests fail closed with 401 UnauthorizedError.
 */
export async function acceptWorkspaceInvitation(
  rawToken: string,
  deps: MemberServiceDeps = {}
): Promise<AcceptedInvitationResultDTO> {
  const session = await (deps.requireSession ?? requireServerSession)();

  const parsed = invitationTokenSchema.safeParse(rawToken);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Tautan undangan tidak valid."
    );
  }

  const db: DatabaseClient = (deps.getDatabase ?? getDb)();
  return acceptInvitationByToken(db, session.actor, parsed.data);
}
