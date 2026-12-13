import { ClientApiError } from "@/lib/auth/client";
import type {
  CreateWorkspaceInvitationPayload,
  UpdateWorkspaceMemberPayload,
} from "@/lib/validation/member";
import type {
  AcceptedInvitationResultDTO,
  CreatedInvitationResultDTO,
  InvitationPreviewDTO,
  WorkspaceInvitationDTO,
  WorkspaceMemberDTO,
} from "@/types/member";

async function readMemberErrorMessage(
  res: Response,
  fallback: string
): Promise<{ message: string; code: string }> {
  try {
    const json = (await res.json()) as {
      message?: string;
      code?: string;
      error?: { message?: string; code?: string };
    };
    const message = json.error?.message ?? json.message ?? fallback;
    const code = json.error?.code ?? json.code ?? "ERROR";
    return { message, code };
  } catch {
    return { message: fallback, code: "ERROR" };
  }
}

export async function apiListWorkspaceMembers(
  workspaceId: string,
  options: { signal?: AbortSignal } = {}
): Promise<WorkspaceMemberDTO[]> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/members`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    }
  );

  if (!res.ok) {
    const err = await readMemberErrorMessage(
      res,
      "Gagal memuat daftar anggota ruang kerja."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { members: WorkspaceMemberDTO[] };
  return Array.isArray(data.members) ? data.members : [];
}

export async function apiUpdateWorkspaceMember(
  workspaceId: string,
  memberId: string,
  payload: UpdateWorkspaceMemberPayload
): Promise<WorkspaceMemberDTO> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );

  if (!res.ok) {
    const err = await readMemberErrorMessage(
      res,
      res.status === 403
        ? "Anda tidak memiliki izin untuk mengubah keanggotaan ini."
        : "Gagal memperbarui data anggota."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { member: WorkspaceMemberDTO };
  return data.member;
}

export async function apiListWorkspaceInvitations(
  workspaceId: string,
  options: { signal?: AbortSignal } = {}
): Promise<WorkspaceInvitationDTO[]> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/invitations`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    }
  );

  if (!res.ok) {
    const err = await readMemberErrorMessage(
      res,
      "Gagal memuat daftar undangan ruang kerja."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { invitations: WorkspaceInvitationDTO[] };
  return Array.isArray(data.invitations) ? data.invitations : [];
}

export async function apiCreateWorkspaceInvitation(
  workspaceId: string,
  payload: CreateWorkspaceInvitationPayload
): Promise<CreatedInvitationResultDTO> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/invitations`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );

  if (!res.ok) {
    const err = await readMemberErrorMessage(
      res,
      res.status === 403
        ? "Anda tidak memiliki izin untuk mengundang anggota."
        : "Gagal membuat undangan anggota."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  return (await res.json()) as CreatedInvitationResultDTO;
}

export async function apiRevokeWorkspaceInvitation(
  workspaceId: string,
  invitationId: string
): Promise<WorkspaceInvitationDTO> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/invitations/${encodeURIComponent(invitationId)}/revoke`,
    {
      method: "POST",
      credentials: "same-origin",
    }
  );

  if (!res.ok) {
    const err = await readMemberErrorMessage(
      res,
      "Gagal membatalkan undangan."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { invitation: WorkspaceInvitationDTO };
  return data.invitation;
}

export async function apiPreviewInvitation(
  token: string,
  options: { signal?: AbortSignal } = {}
): Promise<InvitationPreviewDTO> {
  const res = await fetch(`/api/invitations/${encodeURIComponent(token)}`, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
  });

  if (!res.ok) {
    const err = await readMemberErrorMessage(
      res,
      res.status === 404
        ? "Tautan undangan tidak ditemukan atau tidak valid."
        : "Gagal memuat detail undangan."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { invitation: InvitationPreviewDTO };
  return data.invitation;
}

export async function apiAcceptInvitation(
  token: string
): Promise<AcceptedInvitationResultDTO> {
  const res = await fetch(
    `/api/invitations/${encodeURIComponent(token)}/accept`,
    {
      method: "POST",
      credentials: "same-origin",
    }
  );

  if (!res.ok) {
    const err = await readMemberErrorMessage(
      res,
      "Gagal menerima undangan ruang kerja."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { result: AcceptedInvitationResultDTO };
  return data.result;
}
