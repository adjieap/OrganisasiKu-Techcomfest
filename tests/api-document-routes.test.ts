import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/errors/app-error";
import type { ActivityDocumentDTO } from "@/types/document";

const mockListWorkspaceDocuments = vi.fn();
const mockListActivityDocuments = vi.fn();
const mockCreateActivityDocument = vi.fn();
const mockUpdateActivityDocument = vi.fn();
const mockDeleteActivityDocument = vi.fn();

vi.mock("@/server/services/document.service", () => ({
  listWorkspaceDocuments: (...args: unknown[]) =>
    mockListWorkspaceDocuments(...args),
  listActivityDocuments: (...args: unknown[]) =>
    mockListActivityDocuments(...args),
  createActivityDocument: (...args: unknown[]) =>
    mockCreateActivityDocument(...args),
  updateActivityDocument: (...args: unknown[]) =>
    mockUpdateActivityDocument(...args),
  deleteActivityDocument: (...args: unknown[]) =>
    mockDeleteActivityDocument(...args),
}));

import { GET as getWorkspaceDocumentsRoute } from "@/app/api/workspaces/[workspaceId]/documents/route";
import {
  GET as getActivityDocumentsRoute,
  POST as postActivityDocumentRoute,
} from "@/app/api/workspaces/[workspaceId]/activities/[activityId]/documents/route";
import {
  DELETE as deleteActivityDocumentRoute,
  PATCH as patchActivityDocumentRoute,
} from "@/app/api/workspaces/[workspaceId]/activities/[activityId]/documents/[documentId]/route";

const SAMPLE_DOC: ActivityDocumentDTO = {
  id: "doc-1",
  workspaceId: "ws-1",
  activityId: "act-1",
  activityTitle: "INFEST 2026",
  activityPeriod: "2025/2026",
  isActivityArchived: false,
  title: "Proposal INFEST 2026 Final",
  category: "proposal",
  externalUrl: "https://docs.google.com/document/d/infest-2026",
  visibility: "internal_only",
  notes: "Versi disetujui Dekanat",
  canEdit: true,
  canDelete: true,
  createdByUserId: "user-1",
  creatorName: "Nadia Kusuma",
  createdAt: "2026-05-15T00:00:00.000Z",
  updatedAt: "2026-05-15T00:00:00.000Z",
};

describe("HTTP Route Handlers — Cloud Document", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("handles GET /api/workspaces/[workspaceId]/documents (200 query forwarding & 403)", async () => {
    mockListWorkspaceDocuments.mockResolvedValueOnce([SAMPLE_DOC]);
    const okRes = await getWorkspaceDocumentsRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/documents?category=proposal&q=INFEST"
      ),
      { params: Promise.resolve({ workspaceId: "ws-1" }) }
    );
    expect(okRes.status).toBe(200);
    expect(mockListWorkspaceDocuments).toHaveBeenCalledWith("ws-1", {
      category: "proposal",
      q: "INFEST",
    });

    const json = (await okRes.json()) as { documents: ActivityDocumentDTO[] };
    expect(json.documents).toHaveLength(1);
    expect(json.documents[0]?.title).toBe(SAMPLE_DOC.title);

    mockListWorkspaceDocuments.mockRejectedValueOnce(
      new ForbiddenError("Not a member")
    );
    const forbiddenRes = await getWorkspaceDocumentsRoute(
      new Request("http://localhost/api/workspaces/ws-other/documents"),
      { params: Promise.resolve({ workspaceId: "ws-other" }) }
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it("handles GET & POST /activities/[activityId]/documents (200, 201, 400 invalid JSON, 403, 409 archived)", async () => {
    mockListActivityDocuments.mockResolvedValueOnce([SAMPLE_DOC]);
    const listRes = await getActivityDocumentsRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/documents"
      ),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(listRes.status).toBe(200);

    mockCreateActivityDocument.mockResolvedValueOnce(SAMPLE_DOC);
    const createRes = await postActivityDocumentRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/documents",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: SAMPLE_DOC.title,
            category: "proposal",
            externalUrl: SAMPLE_DOC.externalUrl,
            visibility: "internal_only",
          }),
        }
      ),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(createRes.status).toBe(201);

    const badJsonRes = await postActivityDocumentRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/documents",
        {
          method: "POST",
          body: "{bad-json",
        }
      ),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(badJsonRes.status).toBe(400);

    mockCreateActivityDocument.mockRejectedValueOnce(
      new ForbiddenError("Member cannot create")
    );
    const forbiddenRes = await postActivityDocumentRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/documents",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "Probe",
            category: "surat",
            externalUrl: "https://drive.google.com/file/d/probe",
          }),
        }
      ),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(forbiddenRes.status).toBe(403);

    mockCreateActivityDocument.mockRejectedValueOnce(
      new ConflictError("Activity archived")
    );
    const conflictRes = await postActivityDocumentRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/documents",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "Probe",
            category: "surat",
            externalUrl: "https://drive.google.com/file/d/probe",
          }),
        }
      ),
      { params: Promise.resolve({ workspaceId: "ws-1", activityId: "act-1" }) }
    );
    expect(conflictRes.status).toBe(409);
  });

  it("handles PATCH & DELETE /documents/[documentId] (200, 400 invalid JSON, 404, 409)", async () => {
    mockUpdateActivityDocument.mockResolvedValueOnce({
      ...SAMPLE_DOC,
      visibility: "admin_only",
    });
    const patchRes = await patchActivityDocumentRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/documents/doc-1",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visibility: "admin_only" }),
        }
      ),
      {
        params: Promise.resolve({
          workspaceId: "ws-1",
          activityId: "act-1",
          documentId: "doc-1",
        }),
      }
    );
    expect(patchRes.status).toBe(200);

    const badJsonPatch = await patchActivityDocumentRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/documents/doc-1",
        {
          method: "PATCH",
          body: "{broken",
        }
      ),
      {
        params: Promise.resolve({
          workspaceId: "ws-1",
          activityId: "act-1",
          documentId: "doc-1",
        }),
      }
    );
    expect(badJsonPatch.status).toBe(400);

    mockDeleteActivityDocument.mockResolvedValueOnce({ deletedId: "doc-1" });
    const delRes = await deleteActivityDocumentRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/documents/doc-1",
        { method: "DELETE" }
      ),
      {
        params: Promise.resolve({
          workspaceId: "ws-1",
          activityId: "act-1",
          documentId: "doc-1",
        }),
      }
    );
    expect(delRes.status).toBe(200);

    mockDeleteActivityDocument.mockRejectedValueOnce(
      new NotFoundError("Missing")
    );
    const missingRes = await deleteActivityDocumentRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/documents/doc-x",
        { method: "DELETE" }
      ),
      {
        params: Promise.resolve({
          workspaceId: "ws-1",
          activityId: "act-1",
          documentId: "doc-x",
        }),
      }
    );
    expect(missingRes.status).toBe(404);

    mockDeleteActivityDocument.mockRejectedValueOnce(
      new ConflictError("Archived")
    );
    const archivedDelRes = await deleteActivityDocumentRoute(
      new Request(
        "http://localhost/api/workspaces/ws-1/activities/act-1/documents/doc-1",
        { method: "DELETE" }
      ),
      {
        params: Promise.resolve({
          workspaceId: "ws-1",
          activityId: "act-1",
          documentId: "doc-1",
        }),
      }
    );
    expect(archivedDelRes.status).toBe(409);
  });
});
