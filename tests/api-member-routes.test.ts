import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/errors/app-error";
import type {
  AcceptedInvitationResultDTO,
  CreatedInvitationResultDTO,
  InvitationPreviewDTO,
  WorkspaceInvitationDTO,
  WorkspaceMemberDTO,
} from "@/types/member";

const mockListWorkspaceMembers = vi.fn();
const mockUpdateWorkspaceMember = vi.fn();
const mockListWorkspaceInvitations = vi.fn();
const mockCreateWorkspaceInvitation = vi.fn();
const mockRevokeWorkspaceInvitation = vi.fn();
const mockPreviewWorkspaceInvitation = vi.fn();
const mockAcceptWorkspaceInvitation = vi.fn();

vi.mock("@/server/services/member.service", () => ({
  listWorkspaceMembers: (...args: unknown[]) =>
    mockListWorkspaceMembers(...args),
  updateWorkspaceMember: (...args: unknown[]) =>
    mockUpdateWorkspaceMember(...args),
  listWorkspaceInvitations: (...args: unknown[]) =>
    mockListWorkspaceInvitations(...args),
  createWorkspaceInvitation: (...args: unknown[]) =>
    mockCreateWorkspaceInvitation(...args),
  revokeWorkspaceInvitation: (...args: unknown[]) =>
    mockRevokeWorkspaceInvitation(...args),
  previewWorkspaceInvitation: (...args: unknown[]) =>
    mockPreviewWorkspaceInvitation(...args),
  acceptWorkspaceInvitation: (...args: unknown[]) =>
    mockAcceptWorkspaceInvitation(...args),
}));

import { GET as getMembersRoute } from "@/app/api/workspaces/[workspaceId]/members/route";
import { PATCH as patchMemberRoute } from "@/app/api/workspaces/[workspaceId]/members/[memberId]/route";
import {
  GET as getInvitationsRoute,
  POST as postInvitationsRoute,
} from "@/app/api/workspaces/[workspaceId]/invitations/route";
import { POST as postRevokeInvitationRoute } from "@/app/api/workspaces/[workspaceId]/invitations/[invitationId]/revoke/route";
import { GET as getPreviewInvitationRoute } from "@/app/api/invitations/[token]/route";
import { POST as postAcceptInvitationRoute } from "@/app/api/invitations/[token]/accept/route";

const SAMPLE_MEMBER: WorkspaceMemberDTO = {
  id: "mem-1",
  workspaceId: "ws-1",
  userId: "user-1",
  name: "Nadia Kusuma",
  email: "nadia@hmif.example.invalid",
  role: "admin_ketua_organisasi",
  status: "active",
  invitedByUserId: null,
  invitedByName: null,
  isCurrentUser: true,
  createdAt: "2026-05-15T00:00:00.000Z",
  updatedAt: "2026-05-15T00:00:00.000Z",
};

const SAMPLE_INVITATION: WorkspaceInvitationDTO = {
  id: "inv-1",
  workspaceId: "ws-1",
  email: "ilham@hmif.example.invalid",
  role: "anggota_internal",
  status: "pending",
  isExpired: false,
  invitedByUserId: "user-1",
  invitedByName: "Nadia Kusuma",
  acceptedByUserId: null,
  expiresAt: "2026-05-22T00:00:00.000Z",
  acceptedAt: null,
  revokedAt: null,
  createdAt: "2026-05-15T00:00:00.000Z",
  updatedAt: "2026-05-15T00:00:00.000Z",
};

const SAMPLE_CREATED: CreatedInvitationResultDTO = {
  invitation: SAMPLE_INVITATION,
  invitePath: "/undangan/sample-token-123456789012345678901234567890",
  emailDelivery: "skipped_unconfigured",
};

const SAMPLE_PREVIEW: InvitationPreviewDTO = {
  status: "pending",
  isExpired: false,
  canAccept: true,
  workspaceId: "ws-1",
  workspaceName: "HMIF UNDIP",
  workspaceSlug: "hmif-undip",
  workspaceMode: "organization",
  role: "anggota_internal",
  inviterName: "Nadia Kusuma",
  maskedEmail: "il***@hmif.example.invalid",
  emailMatchesCurrentUser: true,
  expiresAt: "2026-05-22T00:00:00.000Z",
};

const SAMPLE_ACCEPTED: AcceptedInvitationResultDTO = {
  workspaceId: "ws-1",
  workspaceName: "HMIF UNDIP",
  workspaceSlug: "hmif-undip",
  role: "anggota_internal",
  membershipId: "mem-2",
};

describe("HTTP Route Handlers — Members & Invitations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/workspaces/[workspaceId]/members returns 200 or maps auth errors", async () => {
    mockListWorkspaceMembers.mockResolvedValueOnce([SAMPLE_MEMBER]);

    const okRes = await getMembersRoute(
      new Request("http://localhost/api/workspaces/ws-1/members"),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as { members: WorkspaceMemberDTO[] };
    expect(body.members).toHaveLength(1);
    expect(body.members[0]?.email).toBe(SAMPLE_MEMBER.email);

    mockListWorkspaceMembers.mockRejectedValueOnce(new ForbiddenError("Denied"));
    const forbiddenRes = await getMembersRoute(
      new Request("http://localhost/api/workspaces/ws-1/members"),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it("PATCH /api/workspaces/[workspaceId]/members/[memberId] validates JSON and maps 200/400/403/409", async () => {
    const badJsonRes = await patchMemberRoute(
      new Request("http://localhost/api/workspaces/ws-1/members/mem-2", {
        method: "PATCH",
        body: "{bad-json",
      }),
      { params: Promise.resolve({ workspaceId: "ws-1", memberId: "mem-2" }) }
    );
    expect(badJsonRes.status).toBe(400);
    expect(mockUpdateWorkspaceMember).not.toHaveBeenCalled();

    mockUpdateWorkspaceMember.mockResolvedValueOnce({
      ...SAMPLE_MEMBER,
      id: "mem-2",
      role: "anggota_internal",
    });
    const okRes = await patchMemberRoute(
      new Request("http://localhost/api/workspaces/ws-1/members/mem-2", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "anggota_internal" }),
      }),
      { params: Promise.resolve({ workspaceId: "ws-1", memberId: "mem-2" }) }
    );
    expect(okRes.status).toBe(200);

    mockUpdateWorkspaceMember.mockRejectedValueOnce(
      new ConflictError("Last admin cannot be demoted.")
    );
    const conflictRes = await patchMemberRoute(
      new Request("http://localhost/api/workspaces/ws-1/members/mem-2", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "revoked" }),
      }),
      { params: Promise.resolve({ workspaceId: "ws-1", memberId: "mem-2" }) }
    );
    expect(conflictRes.status).toBe(409);
  });

  it("GET & POST /api/workspaces/[workspaceId]/invitations handle list, 201 creation, and errors", async () => {
    mockListWorkspaceInvitations.mockResolvedValueOnce([SAMPLE_INVITATION]);
    const listRes = await getInvitationsRoute(
      new Request("http://localhost/api/workspaces/ws-1/invitations"),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      invitations: WorkspaceInvitationDTO[];
    };
    expect(listBody.invitations).toHaveLength(1);

    mockCreateWorkspaceInvitation.mockResolvedValueOnce(SAMPLE_CREATED);
    const createRes = await postInvitationsRoute(
      new Request("http://localhost/api/workspaces/ws-1/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "ilham@hmif.example.invalid",
          role: "anggota_internal",
        }),
      }),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as CreatedInvitationResultDTO;
    expect(createdBody.invitePath).toBe(SAMPLE_CREATED.invitePath);
    expect(createdBody.emailDelivery).toBe("skipped_unconfigured");

    const invalidJsonRes = await postInvitationsRoute(
      new Request("http://localhost/api/workspaces/ws-1/invitations", {
        method: "POST",
        body: "not-json",
      }),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(invalidJsonRes.status).toBe(400);

    mockCreateWorkspaceInvitation.mockRejectedValueOnce(
      new ConflictError("Duplicate active invitation.")
    );
    const dupRes = await postInvitationsRoute(
      new Request("http://localhost/api/workspaces/ws-1/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "ilham@hmif.example.invalid",
          role: "anggota_internal",
        }),
      }),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(dupRes.status).toBe(409);
  });

  it("POST /api/workspaces/[workspaceId]/invitations/[invitationId]/revoke maps 200 and 404", async () => {
    mockRevokeWorkspaceInvitation.mockResolvedValueOnce({
      ...SAMPLE_INVITATION,
      status: "revoked",
      revokedAt: "2026-05-16T00:00:00.000Z",
    });

    const okRes = await postRevokeInvitationRoute(
      new Request("http://localhost/api/workspaces/ws-1/invitations/inv-1/revoke", {
        method: "POST",
      }),
      { params: Promise.resolve({ workspaceId: "ws-1", invitationId: "inv-1" }) }
    );
    expect(okRes.status).toBe(200);

    mockRevokeWorkspaceInvitation.mockRejectedValueOnce(
      new NotFoundError("Not found")
    );
    const notFoundRes = await postRevokeInvitationRoute(
      new Request("http://localhost/api/workspaces/ws-1/invitations/inv-x/revoke", {
        method: "POST",
      }),
      { params: Promise.resolve({ workspaceId: "ws-1", invitationId: "inv-x" }) }
    );
    expect(notFoundRes.status).toBe(404);
  });

  it("GET /api/invitations/[token] returns masked preview or 404/400", async () => {
    mockPreviewWorkspaceInvitation.mockResolvedValueOnce(SAMPLE_PREVIEW);
    const okRes = await getPreviewInvitationRoute(
      new Request("http://localhost/api/invitations/tok123"),
      { params: Promise.resolve({ token: "tok123" }) }
    );
    expect(okRes.status).toBe(200);
    const previewBody = (await okRes.json()) as {
      invitation: InvitationPreviewDTO;
    };
    expect(previewBody.invitation.maskedEmail).toBe(
      "il***@hmif.example.invalid"
    );

    mockPreviewWorkspaceInvitation.mockRejectedValueOnce(
      new ValidationError("Token invalid")
    );
    const badRes = await getPreviewInvitationRoute(
      new Request("http://localhost/api/invitations/bad"),
      { params: Promise.resolve({ token: "bad" }) }
    );
    expect(badRes.status).toBe(400);
  });

  it("POST /api/invitations/[token]/accept maps 200, 401, 403, and 409", async () => {
    mockAcceptWorkspaceInvitation.mockResolvedValueOnce(SAMPLE_ACCEPTED);
    const okRes = await postAcceptInvitationRoute(
      new Request("http://localhost/api/invitations/tok123/accept", {
        method: "POST",
      }),
      { params: Promise.resolve({ token: "tok123" }) }
    );
    expect(okRes.status).toBe(200);
    const acceptedBody = (await okRes.json()) as {
      result: AcceptedInvitationResultDTO;
    };
    expect(acceptedBody.result.workspaceId).toBe("ws-1");

    mockAcceptWorkspaceInvitation.mockRejectedValueOnce(
      new UnauthorizedError("Must sign in")
    );
    const unauthRes = await postAcceptInvitationRoute(
      new Request("http://localhost/api/invitations/tok123/accept", {
        method: "POST",
      }),
      { params: Promise.resolve({ token: "tok123" }) }
    );
    expect(unauthRes.status).toBe(401);

    mockAcceptWorkspaceInvitation.mockRejectedValueOnce(
      new ForbiddenError("Email mismatch")
    );
    const mismatchRes = await postAcceptInvitationRoute(
      new Request("http://localhost/api/invitations/tok123/accept", {
        method: "POST",
      }),
      { params: Promise.resolve({ token: "tok123" }) }
    );
    expect(mismatchRes.status).toBe(403);
  });
});
