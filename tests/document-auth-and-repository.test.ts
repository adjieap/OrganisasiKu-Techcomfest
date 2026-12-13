import { describe, expect, it, vi } from "vitest";
import type { DatabaseClient } from "@/lib/db";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/errors/app-error";
import { INDONESIAN_ADMIN_TEMPLATES } from "@/lib/templates/indonesian-admin-templates";
import {
  createDocumentSchema,
  documentListQuerySchema,
  isSafeExternalDocumentUrl,
  updateDocumentSchema,
} from "@/lib/validation/document";
import { authorizeActivityWrite } from "@/server/policies/activity-auth";
import type { WorkspaceMembershipLookupRow } from "@/server/policies/workspace-auth";
import {
  createDocumentByAuthorizedContext,
  deleteDocumentByAuthorizedContext,
  getReadableDocumentVisibilitiesForRole,
  updateDocumentByAuthorizedContext,
} from "@/server/repositories/document.repository";
import {
  createActivityDocument,
  deleteActivityDocument,
  updateActivityDocument,
} from "@/server/services/document.service";
import {
  DOCUMENT_CATEGORIES,
  type AuthenticatedActor,
  type DomainRole,
} from "@/types/domain";

const ADMIN_ACTOR: AuthenticatedActor = {
  userId: "user-admin",
  email: "admin@hmif.example.invalid",
  name: "Nadia Kusuma",
};

const MEMBER_ACTOR: AuthenticatedActor = {
  userId: "user-member",
  email: "ilham@hmif.example.invalid",
  name: "Ilham Ramadhan",
};

const FAKE_DB = {} as DatabaseClient;

function makeSession(actor: AuthenticatedActor) {
  return async () => ({
    actor,
    sessionId: `sess-${actor.userId}`,
    expiresAt: new Date("2026-12-31T00:00:00.000Z"),
  });
}

async function makeWritableEventCtx(db: DatabaseClient) {
  return authorizeActivityWrite("ws-1", "act-1", {
    requireSession: makeSession(ADMIN_ACTOR),
    getDatabase: () => db,
    loadMembership: async (): Promise<WorkspaceMembershipLookupRow> => ({
      workspaceId: "ws-1",
      workspaceMode: "organization",
      memberRole: "admin_ketua_organisasi",
      memberStatus: "active",
    }),
    loadActivity: async () => ({
      id: "act-1",
      workspaceId: "ws-1",
      archivedAt: null,
    }),
  });
}

describe("Cloud Document URL & Strict Zod v4 Validation", () => {
  it("accepts only external http:// and https:// URLs and rejects unsafe schemes", () => {
    expect(
      isSafeExternalDocumentUrl("https://drive.google.com/file/d/abc123/view")
    ).toBe(true);
    expect(isSafeExternalDocumentUrl("http://docs.example.org/proposal")).toBe(
      true
    );
    expect(isSafeExternalDocumentUrl("  https://notion.so/notulen-1  ")).toBe(
      true
    );

    expect(isSafeExternalDocumentUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeExternalDocumentUrl("data:text/html,<h1>x</h1>")).toBe(false);
    expect(isSafeExternalDocumentUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeExternalDocumentUrl("ftp://files.example.org/a.pdf")).toBe(
      false
    );
    expect(isSafeExternalDocumentUrl("/relative/path/doc.pdf")).toBe(false);
    expect(isSafeExternalDocumentUrl("not a url")).toBe(false);
    expect(isSafeExternalDocumentUrl("")).toBe(false);
  });

  it("validates createDocumentSchema with safe defaults and .strict() unknown-key rejection", () => {
    const valid = createDocumentSchema.safeParse({
      title: "Proposal INFEST 2026 Final",
      category: "proposal",
      externalUrl: "https://docs.google.com/document/d/infest2026",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.visibility).toBe("all_committee");
      expect(valid.data.notes).toBe("");
    }

    const unsafeUrl = createDocumentSchema.safeParse({
      title: "XSS Probe",
      category: "surat",
      externalUrl: "javascript:alert(document.cookie)",
    });
    expect(unsafeUrl.success).toBe(false);

    const forged = createDocumentSchema.safeParse({
      title: "Proposal Sah",
      category: "proposal",
      externalUrl: "https://drive.google.com/file/d/1",
      workspaceId: "ws-forged",
    });
    expect(forged.success).toBe(false);
  });

  it("enforces partial PATCH semantics without clobbering omitted fields", () => {
    expect(updateDocumentSchema.safeParse({}).success).toBe(false);

    const partialTitle = updateDocumentSchema.safeParse({
      title: "LPJ Revisi 2",
    });
    expect(partialTitle.success).toBe(true);
    if (partialTitle.success) {
      expect(partialTitle.data.title).toBe("LPJ Revisi 2");
      expect(partialTitle.data.notes).toBeUndefined();
      expect(partialTitle.data.visibility).toBeUndefined();
      expect(partialTitle.data.category).toBeUndefined();
      expect(partialTitle.data.externalUrl).toBeUndefined();
    }

    const forgedPatch = updateDocumentSchema.safeParse({
      title: "LPJ Revisi 2",
      createdByUserId: "attacker",
    });
    expect(forgedPatch.success).toBe(false);
  });

  it("validates documentListQuerySchema strictly", () => {
    expect(
      documentListQuerySchema.safeParse({
        category: "lpj",
        activityId: "act-1",
        q: "rekap",
      }).success
    ).toBe(true);

    expect(
      documentListQuerySchema.safeParse({ category: "invalid" }).success
    ).toBe(false);

    expect(
      documentListQuerySchema.safeParse({ visibility: "admin_only" }).success
    ).toBe(false);
  });
});

describe("Role-Based Document Visibility Matrix (PRODUCT.md)", () => {
  it("maps every DomainRole to its exact allowed visibility tiers", () => {
    const cases: ReadonlyArray<readonly [DomainRole, readonly string[]]> = [
      [
        "admin_ketua_organisasi",
        ["all_committee", "internal_only", "admin_only"],
      ],
      [
        "ketua_panitia_independen",
        ["all_committee", "internal_only", "admin_only"],
      ],
      ["ketua_panitia", ["all_committee", "internal_only"]],
      ["koordinator_divisi", ["all_committee", "internal_only"]],
      ["anggota_internal", ["all_committee", "internal_only"]],
      ["panitia_eksternal", ["all_committee"]],
    ];

    for (const [role, expected] of cases) {
      expect(getReadableDocumentVisibilitiesForRole(role)).toEqual(expected);
    }

    // Internal members must never see admin_only documents
    expect(
      getReadableDocumentVisibilitiesForRole("anggota_internal")
    ).not.toContain("admin_only");
    // External committee must never see internal_only or admin_only
    expect(
      getReadableDocumentVisibilitiesForRole("panitia_eksternal")
    ).toEqual(["all_committee"]);
  });
});

describe("Indonesian Administration Template Library Integrity", () => {
  it("covers all 4 administrative categories with unique IDs, checklists, and copyable text", () => {
    expect(INDONESIAN_ADMIN_TEMPLATES.length).toBeGreaterThanOrEqual(4);

    const ids = new Set<string>();
    const categoriesPresent = new Set<string>();

    for (const tpl of INDONESIAN_ADMIN_TEMPLATES) {
      expect(ids.has(tpl.id)).toBe(false);
      ids.add(tpl.id);
      categoriesPresent.add(tpl.category);

      expect(tpl.title.trim().length).toBeGreaterThan(3);
      expect(tpl.summary.trim().length).toBeGreaterThan(10);
      expect(tpl.checklist.length).toBeGreaterThanOrEqual(3);
      expect(tpl.content.trim().length).toBeGreaterThan(50);
    }

    for (const category of DOCUMENT_CATEGORIES) {
      expect(categoriesPresent.has(category)).toBe(true);
    }
  });
});

describe("Authorization Ordering in Document Service", () => {
  it("throws 403 ForbiddenError BEFORE payload validation for unauthorized internal member", async () => {
    const memberDeps = {
      requireSession: makeSession(MEMBER_ACTOR),
      getDatabase: () => FAKE_DB,
      loadMembership: async (): Promise<WorkspaceMembershipLookupRow> => ({
        workspaceId: "ws-1",
        workspaceMode: "organization",
        memberRole: "anggota_internal",
        memberStatus: "active",
      }),
      loadActivity: async () => ({
        id: "act-1",
        workspaceId: "ws-1",
        archivedAt: null,
      }),
    };

    await expect(
      createActivityDocument(
        "ws-1",
        "act-1",
        { title: "", externalUrl: "javascript:alert(1)" },
        memberDeps
      )
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateActivityDocument("ws-1", "act-1", "doc-1", {}, memberDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      deleteActivityDocument("ws-1", "act-1", "", memberDeps)
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("Document Repository Archive Lock & Scope Invariants", () => {
  it("blocks create/update/delete with 409 ConflictError if activity was archived concurrently inside transaction", async () => {
    function buildArchivedMockDb() {
      let selectCall = 0;
      const mockTx = {
        select: () => ({
          from: () => ({
            where: () => ({
              limit: async () => {
                selectCall += 1;
                if (selectCall === 1) return [{ id: "mem-admin" }];
                return [
                  {
                    id: "act-1",
                    title: "INFEST 2026",
                    period: "2025/2026",
                    status: "archived",
                    archivedAt: new Date("2026-06-01T00:00:00.000Z"),
                  },
                ];
              },
            }),
          }),
        }),
      };
      return {
        transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
          cb(mockTx)
        ),
      } as unknown as DatabaseClient;
    }

    const ctxCreate = await makeWritableEventCtx(buildArchivedMockDb());
    await expect(
      createDocumentByAuthorizedContext(ctxCreate, {
        title: "Proposal Terlambat",
        category: "proposal",
        externalUrl: "https://docs.google.com/document/d/late",
        visibility: "all_committee",
        notes: "",
      })
    ).rejects.toThrow(ConflictError);

    const ctxUpdate = await makeWritableEventCtx(buildArchivedMockDb());
    await expect(
      updateDocumentByAuthorizedContext(ctxUpdate, "doc-1", {
        title: "Ubah Judul",
      })
    ).rejects.toThrow(ConflictError);

    const ctxDelete = await makeWritableEventCtx(buildArchivedMockDb());
    await expect(
      deleteDocumentByAuthorizedContext(ctxDelete, "doc-1")
    ).rejects.toThrow(ConflictError);
  });

  it("throws 404 NotFoundError when deleting a non-existent or cross-activity document", async () => {
    let selectCall = 0;
    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectCall += 1;
              if (selectCall === 1) return [{ id: "mem-admin" }];
              return [
                {
                  id: "act-1",
                  title: "INFEST 2026",
                  period: "2025/2026",
                  status: "active",
                  archivedAt: null,
                },
              ];
            },
          }),
        }),
      }),
      delete: () => ({
        where: () => ({
          returning: async () => [],
        }),
      }),
    };
    const mockDb = {
      transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as DatabaseClient;

    const ctx = await makeWritableEventCtx(mockDb);
    await expect(
      deleteDocumentByAuthorizedContext(ctx, "doc-foreign")
    ).rejects.toThrow(NotFoundError);
  });
});
