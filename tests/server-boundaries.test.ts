import { afterEach, describe, expect, it } from "vitest";
import { createDbHandle, type ManagedDatabaseHandle } from "@/lib/db";
import {
  ConfigurationError,
  ForbiddenError,
  toSafeErrorPayload,
  UnauthorizedError,
} from "@/lib/errors/app-error";
import {
  assertCanGrantRole,
  requireWritableDivisionContext,
  requireWritableEventContext,
  resolveDivisionAuthorizedContext,
  resolveEventAuthorizedContext,
  resolveWorkspaceAuthorizedContext,
  type DivisionResourceRecord,
  type EventResourceRecord,
  type WorkspaceAuthorizedContext,
  type WorkspaceMembershipRecord,
  type WritableDivisionContext,
  type WritableEventContext,
} from "@/server/policies/base";
import {
  assertVerifiedRepositoryContext,
  assertWritableRepositoryContext,
} from "@/server/repositories/base";
import type { AuthenticatedActor } from "@/types/domain";

const WS_HMIF = "ws-hmif";
const WS_OTHER = "ws-bem";
const WS_INDEP = "ws-indep";

const EVENT_ACTIVE: EventResourceRecord = {
  id: "ev-1",
  workspaceId: WS_HMIF,
  archivedAt: null,
};
const EVENT_OTHER: EventResourceRecord = {
  id: "ev-2",
  workspaceId: WS_HMIF,
  archivedAt: null,
};
const EVENT_ARCHIVED: EventResourceRecord = {
  id: "ev-arch",
  workspaceId: WS_HMIF,
  archivedAt: new Date("2026-10-01T00:00:00Z"),
};
const EVENT_INDEP: EventResourceRecord = {
  id: "ev-indep",
  workspaceId: WS_INDEP,
  archivedAt: null,
};

const DIV_ACARA: DivisionResourceRecord = {
  id: "div-acara",
  eventId: "ev-1",
  workspaceId: WS_HMIF,
};
const DIV_LOGISTIK: DivisionResourceRecord = {
  id: "div-logistik",
  eventId: "ev-1",
  workspaceId: WS_HMIF,
};

const actor = (userId: string): AuthenticatedActor => ({
  userId,
  email: `${userId}@example.invalid`,
  name: userId,
});

const memberships: WorkspaceMembershipRecord[] = [
  { userId: "u-admin-1", workspaceId: WS_HMIF, workspaceMode: "organization", role: "admin_ketua_organisasi" },
  { userId: "u-admin-2", workspaceId: WS_HMIF, workspaceMode: "organization", role: "admin_ketua_organisasi" },
  { userId: "u-chair", workspaceId: WS_HMIF, workspaceMode: "organization", role: "ketua_panitia", eventId: "ev-1" },
  { userId: "u-coord", workspaceId: WS_HMIF, workspaceMode: "organization", role: "koordinator_divisi", eventId: "ev-1", divisionId: "div-acara" },
  { userId: "u-internal", workspaceId: WS_HMIF, workspaceMode: "organization", role: "anggota_internal", eventId: "ev-1" },
  { userId: "u-external", workspaceId: WS_HMIF, workspaceMode: "organization", role: "panitia_eksternal", eventId: "ev-1" },
  { userId: "u-indep", workspaceId: WS_INDEP, workspaceMode: "independent", role: "ketua_panitia_independen" },
  { userId: "u-outsider", workspaceId: WS_OTHER, workspaceMode: "organization", role: "admin_ketua_organisasi" },
];

describe("Authorization contexts, cross-scope denial, writable seal, and archive protection", () => {
  const handlesToClose: ManagedDatabaseHandle[] = [];

  afterEach(async () => {
    while (handlesToClose.length > 0) {
      const handle = handlesToClose.pop();
      await handle?.pool.end();
    }
  });

  function makeTestDb() {
    const handle = createDbHandle(
      "postgresql://user:pass@ep-test-pooler.ap-southeast-1.aws.neon.tech/organisasiku?sslmode=require",
      "test"
    );
    handlesToClose.push(handle);
    return handle.db;
  }

  it("redacts 500 error messages while preserving safe 401/403 responses", () => {
    const configPayload = toSafeErrorPayload(
      new ConfigurationError("DATABASE_URL=postgresql://admin:secret@host/db")
    );
    expect(configPayload.statusCode).toBe(500);
    expect(configPayload.body.error.message).not.toContain("secret");

    const forbidden = toSafeErrorPayload(new ForbiddenError("Denied."));
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.body.error.message).toBe("Denied.");
  });

  it("restricts workspace contexts to workspace admins and blocks event/external roles", () => {
    const admin1 = resolveWorkspaceAuthorizedContext({
      actor: actor("u-admin-1"),
      workspaceId: WS_HMIF,
      workspaceMode: "organization",
      memberships,
    });
    const admin2 = resolveWorkspaceAuthorizedContext({
      actor: actor("u-admin-2"),
      workspaceId: WS_HMIF,
      workspaceMode: "organization",
      memberships,
    });
    expect(admin1.role).toBe("admin_ketua_organisasi");
    expect(admin2.role).toBe("admin_ketua_organisasi");

    const indep = resolveWorkspaceAuthorizedContext({
      actor: actor("u-indep"),
      workspaceId: WS_INDEP,
      workspaceMode: "independent",
      memberships,
    });
    expect(indep.role).toBe("ketua_panitia_independen");

    for (const blockedUser of ["u-chair", "u-coord", "u-internal", "u-external", "u-outsider"]) {
      expect(() =>
        resolveWorkspaceAuthorizedContext({
          actor: actor(blockedUser),
          workspaceId: WS_HMIF,
          workspaceMode: "organization",
          memberships,
        })
      ).toThrow(ForbiddenError);
    }

    expect(() =>
      resolveWorkspaceAuthorizedContext({
        actor: null,
        workspaceId: WS_HMIF,
        workspaceMode: "organization",
        memberships,
      })
    ).toThrow(UnauthorizedError);
  });

  it("isolates Ketua Panitia and Panitia Eksternal strictly to assigned events", () => {
    const chairCtx = resolveEventAuthorizedContext({
      actor: actor("u-chair"),
      event: EVENT_ACTIVE,
      memberships,
    });
    expect(chairCtx.eventId).toBe("ev-1");
    expect(requireWritableEventContext(chairCtx).isArchived).toBe(false);

    expect(() =>
      resolveEventAuthorizedContext({
        actor: actor("u-chair"),
        event: EVENT_OTHER,
        memberships,
      })
    ).toThrow(ForbiddenError);

    const extCtx = resolveEventAuthorizedContext({
      actor: actor("u-external"),
      event: EVENT_ACTIVE,
      memberships,
    });
    expect(extCtx.isExternal).toBe(true);
    expect(extCtx.canAccessOrgArchive).toBe(false);
    expect(() => requireWritableEventContext(extCtx)).toThrow(ForbiddenError);

    expect(() =>
      resolveEventAuthorizedContext({
        actor: actor("u-external"),
        event: EVENT_OTHER,
        memberships,
      })
    ).toThrow(ForbiddenError);

    expect(() =>
      resolveEventAuthorizedContext({
        actor: actor("u-indep"),
        event: EVENT_ACTIVE,
        memberships,
      })
    ).toThrow(ForbiddenError);
    expect(
      resolveEventAuthorizedContext({
        actor: actor("u-indep"),
        event: EVENT_INDEP,
        memberships,
      }).workspaceId
    ).toBe(WS_INDEP);
  });

  it("uses deterministic role precedence regardless of membership array ordering", () => {
    const orderA: WorkspaceMembershipRecord[] = [
      { userId: "u-multi", workspaceId: WS_HMIF, workspaceMode: "organization", role: "anggota_internal", eventId: "ev-1" },
      { userId: "u-multi", workspaceId: WS_HMIF, workspaceMode: "organization", role: "ketua_panitia", eventId: "ev-1" },
    ];
    const orderB = [...orderA].reverse();

    const ctxA = resolveEventAuthorizedContext({
      actor: actor("u-multi"),
      event: EVENT_ACTIVE,
      memberships: orderA,
    });
    const ctxB = resolveEventAuthorizedContext({
      actor: actor("u-multi"),
      event: EVENT_ACTIVE,
      memberships: orderB,
    });
    expect(ctxA.role).toBe("ketua_panitia");
    expect(ctxB.role).toBe("ketua_panitia");
  });

  it("fails closed when incompatible or ambiguous memberships exist in the same workspace", () => {
    const internalPlusExternal: WorkspaceMembershipRecord[] = [
      { userId: "u-ambig", workspaceId: WS_HMIF, workspaceMode: "organization", role: "anggota_internal", eventId: "ev-1" },
      { userId: "u-ambig", workspaceId: WS_HMIF, workspaceMode: "organization", role: "panitia_eksternal", eventId: "ev-1" },
    ];
    expect(() =>
      resolveEventAuthorizedContext({
        actor: actor("u-ambig"),
        event: EVENT_ACTIVE,
        memberships: internalPlusExternal,
      })
    ).toThrow(ForbiddenError);

    const mixedModes: WorkspaceMembershipRecord[] = [
      { userId: "u-mix", workspaceId: WS_HMIF, workspaceMode: "organization", role: "admin_ketua_organisasi" },
      { userId: "u-mix", workspaceId: WS_HMIF, workspaceMode: "independent", role: "ketua_panitia_independen" },
    ];
    expect(() =>
      resolveWorkspaceAuthorizedContext({
        actor: actor("u-mix"),
        workspaceId: WS_HMIF,
        workspaceMode: "organization",
        memberships: mixedModes,
      })
    ).toThrow(ForbiddenError);

    const wrongModeRole: WorkspaceMembershipRecord[] = [
      { userId: "u-bad-role", workspaceId: WS_HMIF, workspaceMode: "organization", role: "ketua_panitia_independen" },
    ];
    expect(() =>
      resolveEventAuthorizedContext({
        actor: actor("u-bad-role"),
        event: EVENT_ACTIVE,
        memberships: wrongModeRole,
      })
    ).toThrow(ForbiddenError);
  });

  it("keeps Anggota Internal org-wide visibility flexible pending deferred product decision", () => {
    expect(() =>
      resolveEventAuthorizedContext({
        actor: actor("u-internal"),
        event: EVENT_OTHER,
        memberships,
      })
    ).toThrow(ForbiddenError);

    const expanded = resolveEventAuthorizedContext({
      actor: actor("u-internal"),
      event: EVENT_OTHER,
      memberships,
      options: { allowOrgWideInternalRead: true },
    });
    expect(expanded.canAccessOrgArchive).toBe(true);
  });

  it("scopes Koordinator Divisi strictly to assigned division and validates ownership", () => {
    const coordCtx = resolveDivisionAuthorizedContext({
      actor: actor("u-coord"),
      event: EVENT_ACTIVE,
      division: DIV_ACARA,
      memberships,
    });
    expect(requireWritableDivisionContext(coordCtx).divisionId).toBe("div-acara");

    expect(() =>
      resolveDivisionAuthorizedContext({
        actor: actor("u-coord"),
        event: EVENT_ACTIVE,
        division: DIV_LOGISTIK,
        memberships,
      })
    ).toThrow(ForbiddenError);

    expect(() =>
      resolveDivisionAuthorizedContext({
        actor: actor("u-admin-1"),
        event: EVENT_OTHER,
        division: DIV_ACARA,
        memberships,
      })
    ).toThrow(ForbiddenError);
  });

  it("enforces read-only behavior on archived events even for workspace admins", () => {
    const archivedAdminCtx = resolveEventAuthorizedContext({
      actor: actor("u-admin-1"),
      event: EVENT_ARCHIVED,
      memberships,
    });
    expect(archivedAdminCtx.isArchived).toBe(true);
    expect(() => requireWritableEventContext(archivedAdminCtx)).toThrow(ForbiddenError);

    const archivedDivCtx = resolveDivisionAuthorizedContext({
      actor: actor("u-admin-1"),
      event: EVENT_ARCHIVED,
      division: { id: "div-arch", eventId: EVENT_ARCHIVED.id, workspaceId: WS_HMIF },
      memberships,
    });
    expect(() => requireWritableDivisionContext(archivedDivCtx)).toThrow(ForbiddenError);
  });

  it("blocks self-elevation, enforces workspace-mode role grants, and keeps chair invite policy deferred", () => {
    const adminWsCtx = resolveWorkspaceAuthorizedContext({
      actor: actor("u-admin-1"),
      workspaceId: WS_HMIF,
      workspaceMode: "organization",
      memberships,
    });

    expect(() =>
      assertCanGrantRole({
        grantor: adminWsCtx,
        targetUserId: "u-admin-1",
        targetRole: "admin_ketua_organisasi",
      })
    ).toThrow(ForbiddenError);

    // Organization admin cannot grant independent chair role
    expect(() =>
      assertCanGrantRole({
        grantor: adminWsCtx,
        targetUserId: "u-new",
        targetRole: "ketua_panitia_independen",
      })
    ).toThrow(ForbiddenError);

    // Independent chair cannot grant organization admin role
    const indepWsCtx = resolveWorkspaceAuthorizedContext({
      actor: actor("u-indep"),
      workspaceId: WS_INDEP,
      workspaceMode: "independent",
      memberships,
    });
    expect(() =>
      assertCanGrantRole({
        grantor: indepWsCtx,
        targetUserId: "u-new",
        targetRole: "admin_ketua_organisasi",
      })
    ).toThrow(ForbiddenError);

    expect(() =>
      assertCanGrantRole({
        grantor: adminWsCtx,
        targetUserId: "u-new",
        targetRole: "ketua_panitia",
      })
    ).not.toThrow();

    const chairCtx = resolveEventAuthorizedContext({
      actor: actor("u-chair"),
      event: EVENT_ACTIVE,
      memberships,
    });
    expect(() =>
      assertCanGrantRole({
        grantor: chairCtx,
        targetUserId: "u-new",
        targetRole: "panitia_eksternal",
      })
    ).toThrow(ForbiddenError);

    expect(() =>
      assertCanGrantRole({
        grantor: chairCtx,
        targetUserId: "u-new",
        targetRole: "panitia_eksternal",
        options: { ketuaPanitiaCanInvite: true },
      })
    ).not.toThrow();
    expect(() =>
      assertCanGrantRole({
        grantor: chairCtx,
        targetUserId: "u-new",
        targetRole: "admin_ketua_organisasi",
        options: { ketuaPanitiaCanInvite: true },
      })
    ).toThrow(ForbiddenError);
  });

  it("enforces WRITABLE_CONTEXT_SEAL and rejects read-only, forged, and cross-kind contexts in repositories", () => {
    const db = makeTestDb();

    // Regression test (Audit H-1): unarchived read-only panitia_eksternal & anggota_internal
    // MUST fail assertWritableRepositoryContext even if cast as WritableEventContext
    const externalReadCtx = resolveEventAuthorizedContext({
      actor: actor("u-external"),
      event: EVENT_ACTIVE,
      memberships,
    });
    expect(() =>
      assertWritableRepositoryContext(
        { db, auth: externalReadCtx as unknown as WritableEventContext },
        "event"
      )
    ).toThrow(ForbiddenError);

    const internalReadCtx = resolveEventAuthorizedContext({
      actor: actor("u-internal"),
      event: EVENT_ACTIVE,
      memberships,
    });
    expect(() =>
      assertWritableRepositoryContext(
        { db, auth: internalReadCtx as unknown as WritableEventContext },
        "event"
      )
    ).toThrow(ForbiddenError);

    // Even a chair's un-upgraded read EventAuthorizedContext must fail without requireWritableEventContext
    const chairReadCtx = resolveEventAuthorizedContext({
      actor: actor("u-chair"),
      event: EVENT_ACTIVE,
      memberships,
    });
    expect(() =>
      assertWritableRepositoryContext(
        { db, auth: chairReadCtx as unknown as WritableEventContext },
        "event"
      )
    ).toThrow(ForbiddenError);

    // Upgraded writable event context succeeds for event writes, fails for division writes (cross-kind)
    const chairWritableCtx = requireWritableEventContext(chairReadCtx);
    expect(() =>
      assertWritableRepositoryContext({ db, auth: chairWritableCtx }, "event")
    ).not.toThrow();
    expect(() =>
      assertWritableRepositoryContext(
        { db, auth: chairWritableCtx as unknown as WritableDivisionContext },
        "division"
      )
    ).toThrow(ForbiddenError);

    // Forged plain object fails verified and writable checks
    const forgedContext = {
      kind: "workspace",
      actor: actor("u-attacker"),
      workspaceId: WS_HMIF,
      workspaceMode: "organization",
      role: "admin_ketua_organisasi",
    } as unknown as WorkspaceAuthorizedContext;
    expect(() =>
      assertVerifiedRepositoryContext({ db, auth: forgedContext }, "workspace")
    ).toThrow(ForbiddenError);

    const forgedWritable = {
      kind: "event",
      actor: actor("u-attacker"),
      workspaceId: WS_HMIF,
      eventId: "ev-1",
      role: "admin_ketua_organisasi",
      isExternal: false,
      canAccessOrgArchive: true,
      isArchived: false,
    } as unknown as WritableEventContext;
    expect(() =>
      assertWritableRepositoryContext({ db, auth: forgedWritable }, "event")
    ).toThrow(ForbiddenError);
  });
});
