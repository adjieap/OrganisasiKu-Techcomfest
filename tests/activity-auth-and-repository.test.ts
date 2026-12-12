import { is, SQL } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { DatabaseClient } from "@/lib/db";
import type { ActivityRow } from "@/lib/db/activity-schema";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import {
  activityListQuerySchema,
  createActivitySchema,
  isValidIsoCalendarDate,
  updateActivitySchema,
} from "@/lib/validation/activity";
import {
  authorizeActivityCreate,
  authorizeActivityListRead,
  authorizeActivityRead,
  authorizeActivityWrite,
} from "@/server/policies/activity-auth";
import type { WorkspaceMembershipLookupRow } from "@/server/policies/workspace-auth";
import {
  archiveActivityByAuthorizedContext,
  createActivityByAuthorizedContext,
  updateActivityByAuthorizedContext,
} from "@/server/repositories/activity.repository";
import type { WritableEventRepositoryContext } from "@/server/repositories/base";
import {
  archiveAuthorizedActivity,
  createWorkspaceActivity,
  listWorkspaceActivities,
  updateAuthorizedActivity,
} from "@/server/services/activity.service";
import type { AuthenticatedActor } from "@/types/domain";

const ADMIN_ACTOR: AuthenticatedActor = {
  userId: "user-admin",
  email: "admin@hmif.example.invalid",
  name: "Nadia Admin",
};

const MEMBER_ACTOR: AuthenticatedActor = {
  userId: "user-member",
  email: "member@hmif.example.invalid",
  name: "Budi Anggota",
};

const INDEP_CHAIR: AuthenticatedActor = {
  userId: "user-indep",
  email: "chair@indep.example.invalid",
  name: "Raka Independen",
};

const FAKE_DB = {} as DatabaseClient;

function makeSession(actor: AuthenticatedActor) {
  return async () => ({
    actor,
    sessionId: `sess-${actor.userId}`,
    expiresAt: new Date(Date.now() + 60_000),
  });
}

const VALID_CREATE_BODY = {
  title: "Latihan Keterampilan Manajemen Mahasiswa",
  chairName: "Dimas Pratama",
  startDate: "2026-08-10",
  endDate: "2026-08-12",
  status: "planned" as const,
  description: "Pelatihan kepemimpinan mahasiswa baru.",
  period: "2026/2027",
  location: "Auditorium FSM UNDIP",
};

function isSqlNowExpression(value: unknown): boolean {
  if (!is(value, SQL)) return false;
  const queryText = value.queryChunks
    .map((chunk) =>
      typeof chunk === "object" &&
      chunk !== null &&
      "value" in chunk &&
      Array.isArray((chunk as { value: unknown }).value)
        ? (chunk as { value: string[] }).value.join("")
        : String(chunk)
    )
    .join("");
  return /now\(\)/i.test(queryText);
}

function makeInMemoryActivityTxDb(initialRow: ActivityRow) {
  let row: ActivityRow = { ...initialRow };
  let activeAdminPresent = true;
  let updateWhereCount = 0;
  let simulatedDbClockMs = Math.max(
    initialRow.createdAt.getTime(),
    initialRow.updatedAt.getTime()
  );
  const capturedSetPatches: Array<Record<string, unknown>> = [];

  // Serialize concurrent transactions to model PostgreSQL row-level UPDATE locks
  let lockChain = Promise.resolve();

  const createTx = () => ({
    select: vi.fn((shape: Record<string, unknown>) => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => {
            if ("name" in shape) {
              return [{ name: ADMIN_ACTOR.name }];
            }
            if ("status" in shape && "archivedAt" in shape) {
              return [
                {
                  id: row.id,
                  status: row.status,
                  archivedAt: row.archivedAt,
                },
              ];
            }
            return activeAdminPresent ? [{ id: "mem-1" }] : [];
          }),
        })),
      })),
    })),
    update: vi.fn(() => ({
      set: vi.fn((patch: Record<string, unknown>) => {
        capturedSetPatches.push(patch);
        return {
          where: vi.fn(() => ({
            returning: vi.fn(async () => {
              updateWhereCount += 1;
              // Enforce PostgreSQL conditional `WHERE archived_at IS NULL AND status <> 'archived'`
              if (row.archivedAt !== null || row.status === "archived") {
                return [];
              }
              simulatedDbClockMs += 1000;
              const txNow = new Date(simulatedDbClockMs);
              const resolvedPatch: Partial<ActivityRow> = {
                ...(patch as Partial<ActivityRow>),
              };
              if (isSqlNowExpression(patch.updatedAt)) {
                resolvedPatch.updatedAt = txNow;
              }
              if (isSqlNowExpression(patch.archivedAt)) {
                resolvedPatch.archivedAt = txNow;
              }
              row = {
                ...row,
                ...resolvedPatch,
                updatedAt:
                  resolvedPatch.updatedAt instanceof Date
                    ? resolvedPatch.updatedAt
                    : txNow,
              };
              return [{ ...row }];
            }),
          })),
        };
      }),
    })),
  });

  const db = {
    transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      let release!: () => void;
      const prev = lockChain;
      lockChain = new Promise<void>((resolve) => {
        release = resolve;
      });
      await prev;
      try {
        return await cb(createTx());
      } finally {
        release();
      }
    }),
  } as unknown as DatabaseClient;

  return {
    db,
    getRow: () => row,
    setRow: (next: ActivityRow) => {
      row = { ...next };
    },
    setActiveAdminPresent: (present: boolean) => {
      activeAdminPresent = present;
    },
    getUpdateWhereCount: () => updateWhereCount,
    getCapturedSetPatches: () => capturedSetPatches,
  };
}

describe("Activity Zod validation schemas", () => {
  it("validates real Gregorian calendar dates and date range ordering", () => {
    expect(isValidIsoCalendarDate("2026-08-10")).toBe(true);
    expect(isValidIsoCalendarDate("2024-02-29")).toBe(true); // leap year
    expect(isValidIsoCalendarDate("2026-02-29")).toBe(false); // non-leap year
    expect(isValidIsoCalendarDate("2026-04-31")).toBe(false);
    expect(isValidIsoCalendarDate("2026/08/10")).toBe(false);

    const parsed = createActivitySchema.parse({
      ...VALID_CREATE_BODY,
      period: "   ",
      location: "",
    });
    expect(parsed.period).toBeNull();
    expect(parsed.location).toBeNull();

    expect(
      createActivitySchema.safeParse({
        ...VALID_CREATE_BODY,
        startDate: "2026-08-15",
        endDate: "2026-08-10",
      }).success
    ).toBe(false);
  });

  it("rejects missing required fields, archived status on create/update, and forged extra fields", () => {
    expect(
      createActivitySchema.safeParse({
        ...VALID_CREATE_BODY,
        chairName: "",
      }).success
    ).toBe(false);

    expect(
      createActivitySchema.safeParse({
        ...VALID_CREATE_BODY,
        status: "archived",
      }).success
    ).toBe(false);

    expect(
      updateActivitySchema.safeParse({
        ...VALID_CREATE_BODY,
        status: "archived",
      }).success
    ).toBe(false);

    // Extra server-owned fields must be rejected via .strict()
    expect(
      createActivitySchema.safeParse({
        ...VALID_CREATE_BODY,
        workspaceId: "ws-forged",
      }).success
    ).toBe(false);

    expect(
      updateActivitySchema.safeParse({
        ...VALID_CREATE_BODY,
        archivedAt: null,
      }).success
    ).toBe(false);

    expect(
      activityListQuerySchema.safeParse({
        status: "archived",
        period: "2026/2027",
        q: "LKMM",
      }).success
    ).toBe(true);
    expect(
      activityListQuerySchema.safeParse({ status: "invalid_status" }).success
    ).toBe(false);
  });

  it("handles omitted, undefined, null, empty, and trimmed optional period/location fields under Zod v4 while preserving .strict()", () => {
    const minimalCreate = {
      title: "Seminar Nasional",
      chairName: "Dimas Pratama",
      startDate: "2026-08-10",
      endDate: "2026-08-12",
    };

    // Omitted keys on create & update normalize to null
    const parsedOmittedCreate = createActivitySchema.parse(minimalCreate);
    expect(parsedOmittedCreate.period).toBeNull();
    expect(parsedOmittedCreate.location).toBeNull();
    expect(parsedOmittedCreate.status).toBe("planned");
    expect(parsedOmittedCreate.description).toBe("");

    const parsedOmittedUpdate = updateActivitySchema.parse({
      ...minimalCreate,
      status: "active",
    });
    expect(parsedOmittedUpdate.period).toBeNull();
    expect(parsedOmittedUpdate.location).toBeNull();

    // Explicit undefined and explicit null normalize to null
    const parsedUndefined = createActivitySchema.parse({
      ...minimalCreate,
      period: undefined,
      location: undefined,
    });
    expect(parsedUndefined.period).toBeNull();
    expect(parsedUndefined.location).toBeNull();

    const parsedNull = updateActivitySchema.parse({
      ...minimalCreate,
      status: "completed",
      period: null,
      location: null,
    });
    expect(parsedNull.period).toBeNull();
    expect(parsedNull.location).toBeNull();

    // Whitespace / empty strings normalize to null; non-empty strings are trimmed
    const parsedTrimmed = createActivitySchema.parse({
      ...minimalCreate,
      period: "  2026/2027  ",
      location: "  Gedung Dekanat  ",
    });
    expect(parsedTrimmed.period).toBe("2026/2027");
    expect(parsedTrimmed.location).toBe("Gedung Dekanat");

    // Non-string types and overlong values remain rejected
    expect(
      createActivitySchema.safeParse({ ...minimalCreate, period: 2026 }).success
    ).toBe(false);
    expect(
      createActivitySchema.safeParse({
        ...minimalCreate,
        period: "a".repeat(41),
      }).success
    ).toBe(false);
    expect(
      createActivitySchema.safeParse({
        ...minimalCreate,
        location: "b".repeat(161),
      }).success
    ).toBe(false);

    // .strict() still rejects forged unknown fields even when optional keys are omitted
    expect(
      createActivitySchema.safeParse({
        ...minimalCreate,
        createdByUserId: "forged-user",
      }).success
    ).toBe(false);
    expect(
      updateActivitySchema.safeParse({
        ...minimalCreate,
        status: "active",
        archivedByUserId: null,
      }).success
    ).toBe(false);
  });
});

describe("Activity database-backed authorization policies", () => {
  const orgAdminMembership: WorkspaceMembershipLookupRow = {
    workspaceId: "ws-org",
    workspaceMode: "organization",
    memberRole: "admin_ketua_organisasi",
    memberStatus: "active",
  };

  const orgInternalMembership: WorkspaceMembershipLookupRow = {
    workspaceId: "ws-org",
    workspaceMode: "organization",
    memberRole: "anggota_internal",
    memberStatus: "active",
  };

  const indepChairMembership: WorkspaceMembershipLookupRow = {
    workspaceId: "ws-indep",
    workspaceMode: "independent",
    memberRole: "ketua_panitia_independen",
    memberStatus: "active",
  };

  const indepInternalMembership: WorkspaceMembershipLookupRow = {
    workspaceId: "ws-indep",
    workspaceMode: "independent",
    memberRole: "anggota_internal",
    memberStatus: "active",
  };

  it("allows active organization anggota_internal to read activities but blocks create/edit/archive", async () => {
    const listCtx = await authorizeActivityListRead("ws-org", {
      requireSession: makeSession(MEMBER_ACTOR),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => orgInternalMembership,
    });
    expect(listCtx.canManageActivities).toBe(false);
    expect(listCtx.auth.workspaceId).toBe("ws-org");

    const readCtx = await authorizeActivityRead("ws-org", "act-1", {
      requireSession: makeSession(MEMBER_ACTOR),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => orgInternalMembership,
      loadActivity: async () => ({
        id: "act-1",
        workspaceId: "ws-org",
        archivedAt: null,
      }),
    });
    expect(readCtx.canManageActivities).toBe(false);
    expect(readCtx.auth.eventId).toBe("act-1");

    await expect(
      authorizeActivityCreate("ws-org", {
        requireSession: makeSession(MEMBER_ACTOR),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => orgInternalMembership,
      })
    ).rejects.toThrow(ForbiddenError);

    const loadActivitySpy = vi.fn();
    await expect(
      authorizeActivityWrite("ws-org", "act-1", {
        requireSession: makeSession(MEMBER_ACTOR),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => orgInternalMembership,
        loadActivity: loadActivitySpy,
      })
    ).rejects.toThrow(ForbiddenError);
    // Must reject non-admin BEFORE querying activity existence (prevents ID enumeration)
    expect(loadActivitySpy).not.toHaveBeenCalled();
  });

  it("allows ketua_panitia_independen in independent workspace while restricting non-admin independent members", async () => {
    const chairList = await authorizeActivityListRead("ws-indep", {
      requireSession: makeSession(INDEP_CHAIR),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => indepChairMembership,
    });
    expect(chairList.canManageActivities).toBe(true);

    const chairWrite = await authorizeActivityWrite("ws-indep", "act-indep", {
      requireSession: makeSession(INDEP_CHAIR),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => indepChairMembership,
      loadActivity: async () => ({
        id: "act-indep",
        workspaceId: "ws-indep",
        archivedAt: null,
      }),
    });
    expect(chairWrite.auth.eventId).toBe("act-indep");

    await expect(
      authorizeActivityListRead("ws-indep", {
        requireSession: makeSession(MEMBER_ACTOR),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => indepInternalMembership,
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      authorizeActivityRead("ws-indep", "act-indep", {
        requireSession: makeSession(MEMBER_ACTOR),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => indepInternalMembership,
        loadActivity: async () => ({
          id: "act-indep",
          workspaceId: "ws-indep",
          archivedAt: null,
        }),
      })
    ).rejects.toThrow(ForbiddenError);
  });

  it("blocks inactive, revoked, and cross-workspace users without revealing activity existence", async () => {
    const loadActivitySpy = vi.fn();

    for (const status of ["inactive", "revoked"] as const) {
      await expect(
        authorizeActivityRead("ws-org", "act-1", {
          requireSession: makeSession(ADMIN_ACTOR),
          getDatabase: () => FAKE_DB,
          loadMembership: async () => ({
            ...orgAdminMembership,
            memberStatus: status,
          }),
          loadActivity: loadActivitySpy,
        })
      ).rejects.toThrow(ForbiddenError);
    }

    await expect(
      authorizeActivityWrite("ws-org", "act-1", {
        requireSession: makeSession(ADMIN_ACTOR),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => null,
        loadActivity: loadActivitySpy,
      })
    ).rejects.toThrow(ForbiddenError);

    expect(loadActivitySpy).not.toHaveBeenCalled();
  });

  it("allows reading archived activities but blocks writing/re-archiving archived activities", async () => {
    const archivedEvent = {
      id: "act-archived",
      workspaceId: "ws-org",
      archivedAt: new Date("2026-09-01T00:00:00.000Z"),
    };

    const readCtx = await authorizeActivityRead("ws-org", "act-archived", {
      requireSession: makeSession(ADMIN_ACTOR),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => orgAdminMembership,
      loadActivity: async () => archivedEvent,
    });
    expect(readCtx.auth.isArchived).toBe(true);

    await expect(
      authorizeActivityWrite("ws-org", "act-archived", {
        requireSession: makeSession(ADMIN_ACTOR),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => orgAdminMembership,
        loadActivity: async () => archivedEvent,
      })
    ).rejects.toThrow(ForbiddenError);
  });

  it("enforces authorization before payload validation without leaking activity existence", async () => {
    const loadActivitySpy = vi.fn();

    const memberDeps = {
      requireSession: makeSession(MEMBER_ACTOR),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => orgInternalMembership,
      loadActivity: loadActivitySpy,
    };
    const outsiderDeps = {
      requireSession: makeSession(MEMBER_ACTOR),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => null,
      loadActivity: loadActivitySpy,
    };

    // Internal member with omitted optional fields or malformed payload receives ForbiddenError (not ValidationError)
    await expect(
      createWorkspaceActivity(
        "ws-org",
        { title: "", chairName: "", startDate: "bad", endDate: "bad" },
        memberDeps
      )
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateAuthorizedActivity(
        "ws-org",
        "act-1",
        { status: "archived" },
        memberDeps
      )
    ).rejects.toThrow(ForbiddenError);

    // Cross-workspace outsider with malformed payload or query receives ForbiddenError
    await expect(
      createWorkspaceActivity("ws-org", { invalid: true }, outsiderDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateAuthorizedActivity("ws-org", "act-missing", { invalid: true }, outsiderDeps)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      listWorkspaceActivities("ws-org", { status: "not_a_status" }, outsiderDeps)
    ).rejects.toThrow(ForbiddenError);

    // Anti-enumeration: loadActivity was never queried for unauthorized callers
    expect(loadActivitySpy).not.toHaveBeenCalled();

    // Authorized admin targeting an archived activity with malformed payload still gets ForbiddenError (immutable)
    await expect(
      updateAuthorizedActivity(
        "ws-org",
        "act-archived",
        { title: "", status: "archived" },
        {
          requireSession: makeSession(ADMIN_ACTOR),
          getDatabase: () => FAKE_DB,
          loadMembership: async () => orgAdminMembership,
          loadActivity: async () => ({
            id: "act-archived",
            workspaceId: "ws-org",
            archivedAt: new Date("2026-09-01T00:00:00.000Z"),
          }),
        }
      )
    ).rejects.toThrow(ForbiddenError);
  });

  it("returns NotFoundError only to authorized workspace members when activity is absent from that workspace", async () => {
    await expect(
      authorizeActivityRead("ws-org", "act-missing", {
        requireSession: makeSession(ADMIN_ACTOR),
        getDatabase: () => FAKE_DB,
        loadMembership: async () => orgAdminMembership,
        loadActivity: async () => null,
      })
    ).rejects.toThrow(NotFoundError);
  });
});

describe("Mandatory irreversible archive & concurrency security guarantees", () => {
  const baseRow: ActivityRow = {
    id: "act-1",
    workspaceId: "ws-org",
    title: "LKMM 2026",
    description: "Deskripsi awal",
    period: "2026/2027",
    location: "Auditorium FSM",
    chairName: "Dimas Pratama",
    status: "active",
    startDate: "2026-08-10",
    endDate: "2026-08-12",
    archivedAt: null,
    archivedByUserId: null,
    createdByUserId: ADMIN_ACTOR.userId,
    createdAt: new Date("2026-07-01T00:00:00.000Z"),
    updatedAt: new Date("2026-07-01T00:00:00.000Z"),
  };

  const orgAdminMembership: WorkspaceMembershipLookupRow = {
    workspaceId: "ws-org",
    workspaceMode: "organization",
    memberRole: "admin_ketua_organisasi",
    memberStatus: "active",
  };

  it("rejects forged plain-object contexts at repository boundary", async () => {
    const forged = {
      db: FAKE_DB,
      auth: {
        kind: "event",
        actor: ADMIN_ACTOR,
        workspaceId: "ws-org",
        eventId: "act-1",
        role: "admin_ketua_organisasi",
        isExternal: false,
        canAccessOrgArchive: true,
        isArchived: false,
      },
    } as unknown as WritableEventRepositoryContext;

    await expect(
      updateActivityByAuthorizedContext(forged, {
        ...VALID_CREATE_BODY,
        status: "active",
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(archiveActivityByAuthorizedContext(forged)).rejects.toThrow(
      ForbiddenError
    );
  });

  it("enforces atomic conditional archive and blocks concurrent update from bypassing archive lock", async () => {
    const store = makeInMemoryActivityTxDb(baseRow);

    // Both requests pass pre-tx authorization while activity is still active (archivedAt === null)
    const [ctxArchive, ctxUpdate] = await Promise.all([
      authorizeActivityWrite("ws-org", "act-1", {
        requireSession: makeSession(ADMIN_ACTOR),
        getDatabase: () => store.db,
        loadMembership: async () => orgAdminMembership,
        loadActivity: async () => ({
          id: "act-1",
          workspaceId: "ws-org",
          archivedAt: null,
        }),
      }),
      authorizeActivityWrite("ws-org", "act-1", {
        requireSession: makeSession(ADMIN_ACTOR),
        getDatabase: () => store.db,
        loadMembership: async () => orgAdminMembership,
        loadActivity: async () => ({
          id: "act-1",
          workspaceId: "ws-org",
          archivedAt: null,
        }),
      }),
    ]);

    // Execute archive and update concurrently
    const [archiveOutcome, updateOutcome] = await Promise.allSettled([
      archiveActivityByAuthorizedContext(ctxArchive),
      updateActivityByAuthorizedContext(ctxUpdate, {
        ...VALID_CREATE_BODY,
        title: "Attempted Post-Archive Overwrite",
        status: "active",
      }),
    ]);

    expect(archiveOutcome.status).toBe("fulfilled");
    if (archiveOutcome.status === "fulfilled") {
      expect(archiveOutcome.value.status).toBe("archived");
      expect(archiveOutcome.value.isArchived).toBe(true);
      expect(archiveOutcome.value.archivedAt).toBeTruthy();
      expect(archiveOutcome.value.archivedByUserId).toBe(ADMIN_ACTOR.userId);
      expect(archiveOutcome.value.canEdit).toBe(false);
      expect(archiveOutcome.value.canArchive).toBe(false);
    }

    // Concurrent update MUST fail closed with ForbiddenError and MUST NOT modify or restore row
    expect(updateOutcome.status).toBe("rejected");
    if (updateOutcome.status === "rejected") {
      expect(updateOutcome.reason).toBeInstanceOf(ForbiddenError);
    }

    const finalRow = store.getRow();
    expect(finalRow.status).toBe("archived");
    expect(finalRow.archivedAt).not.toBeNull();
    expect(finalRow.title).toBe("LKMM 2026");
  });

  it("blocks concurrent double-archive so original archivedAt and archivedByUserId are never overwritten", async () => {
    const store = makeInMemoryActivityTxDb(baseRow);

    const ctx1 = await authorizeActivityWrite("ws-org", "act-1", {
      requireSession: makeSession(ADMIN_ACTOR),
      getDatabase: () => store.db,
      loadMembership: async () => orgAdminMembership,
      loadActivity: async () => ({
        id: "act-1",
        workspaceId: "ws-org",
        archivedAt: null,
      }),
    });
    const ctx2 = await authorizeActivityWrite("ws-org", "act-1", {
      requireSession: makeSession(ADMIN_ACTOR),
      getDatabase: () => store.db,
      loadMembership: async () => orgAdminMembership,
      loadActivity: async () => ({
        id: "act-1",
        workspaceId: "ws-org",
        archivedAt: null,
      }),
    });

    const [first, second] = await Promise.allSettled([
      archiveActivityByAuthorizedContext(ctx1),
      archiveActivityByAuthorizedContext(ctx2),
    ]);

    expect(first.status).toBe("fulfilled");
    expect(second.status).toBe("rejected");
    if (second.status === "rejected") {
      expect(second.reason).toBeInstanceOf(ForbiddenError);
    }
  });

  it("blocks update and archive when admin membership is revoked mid-flight (TOCTOU)", async () => {
    const store = makeInMemoryActivityTxDb(baseRow);

    const ctx = await authorizeActivityWrite("ws-org", "act-1", {
      requireSession: makeSession(ADMIN_ACTOR),
      getDatabase: () => store.db,
      loadMembership: async () => orgAdminMembership,
      loadActivity: async () => ({
        id: "act-1",
        workspaceId: "ws-org",
        archivedAt: null,
      }),
    });

    // Simulate revocation occurring between authorization check and transaction execution
    store.setActiveAdminPresent(false);

    await expect(
      updateActivityByAuthorizedContext(ctx, {
        ...VALID_CREATE_BODY,
        status: "active",
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(archiveActivityByAuthorizedContext(ctx)).rejects.toThrow(
      ForbiddenError
    );

    expect(store.getUpdateWhereCount()).toBe(0);
  });

  it("uses PostgreSQL server-side sql`now()` for updatedAt and archivedAt instead of local Node.js Date()", async () => {
    // Simulate a row created on a PostgreSQL server whose clock is ahead of local Node.js time
    const futureServerCreatedAt = new Date(Date.now() + 60_000);
    const store = makeInMemoryActivityTxDb({
      ...baseRow,
      createdAt: futureServerCreatedAt,
      updatedAt: futureServerCreatedAt,
    });

    const updateCtx = await authorizeActivityWrite("ws-org", "act-1", {
      requireSession: makeSession(ADMIN_ACTOR),
      getDatabase: () => store.db,
      loadMembership: async () => orgAdminMembership,
      loadActivity: async () => ({
        id: "act-1",
        workspaceId: "ws-org",
        archivedAt: null,
      }),
    });

    const updated = await updateActivityByAuthorizedContext(updateCtx, {
      ...VALID_CREATE_BODY,
      title: "Updated With Server Clock",
      status: "active",
    });

    const archiveCtx = await authorizeActivityWrite("ws-org", "act-1", {
      requireSession: makeSession(ADMIN_ACTOR),
      getDatabase: () => store.db,
      loadMembership: async () => orgAdminMembership,
      loadActivity: async () => ({
        id: "act-1",
        workspaceId: "ws-org",
        archivedAt: null,
      }),
    });

    const archived = await archiveActivityByAuthorizedContext(archiveCtx);

    const patches = store.getCapturedSetPatches();
    expect(patches).toHaveLength(2);

    // Update patch must pass sql`now()` (NOT a JS Date instance)
    expect(patches[0]?.updatedAt).not.toBeInstanceOf(Date);
    expect(isSqlNowExpression(patches[0]?.updatedAt)).toBe(true);

    // Archive patch must pass sql`now()` for both archivedAt and updatedAt
    expect(patches[1]?.archivedAt).not.toBeInstanceOf(Date);
    expect(patches[1]?.updatedAt).not.toBeInstanceOf(Date);
    expect(isSqlNowExpression(patches[1]?.archivedAt)).toBe(true);
    expect(isSqlNowExpression(patches[1]?.updatedAt)).toBe(true);

    // Monotonic against server-generated createdAt even when app clock lags
    expect(new Date(updated.updatedAt).getTime()).toBeGreaterThanOrEqual(
      futureServerCreatedAt.getTime()
    );
    expect(new Date(archived.archivedAt!).getTime()).toBeGreaterThanOrEqual(
      new Date(updated.updatedAt).getTime()
    );
    expect(archived.archivedAt).toBe(archived.updatedAt);
  });

  it("rejects creating or updating with status=archived at service & repository boundaries for authorized admins", async () => {
    const adminCreateDeps = {
      requireSession: makeSession(ADMIN_ACTOR),
      getDatabase: () => FAKE_DB,
      loadMembership: async () => orgAdminMembership,
    };
    const adminUpdateDeps = {
      ...adminCreateDeps,
      loadActivity: async () => ({
        id: "act-1",
        workspaceId: "ws-org",
        archivedAt: null,
      }),
    };

    await expect(
      createWorkspaceActivity(
        "ws-org",
        {
          ...VALID_CREATE_BODY,
          status: "archived",
        },
        adminCreateDeps
      )
    ).rejects.toThrow(ValidationError);

    await expect(
      updateAuthorizedActivity(
        "ws-org",
        "act-1",
        {
          ...VALID_CREATE_BODY,
          status: "archived",
        },
        adminUpdateDeps
      )
    ).rejects.toThrow(ValidationError);

    const createCtx = await authorizeActivityCreate("ws-org", adminCreateDeps);
    await expect(
      createActivityByAuthorizedContext(createCtx, {
        ...VALID_CREATE_BODY,
        status: "archived" as unknown as "planned",
      })
    ).rejects.toThrow(ValidationError);

    // Service-level archive on already-archived row fails closed with ForbiddenError
    await expect(
      archiveAuthorizedActivity("ws-org", "act-1", {
        ...adminCreateDeps,
        loadActivity: async () => ({
          id: "act-1",
          workspaceId: "ws-org",
          archivedAt: new Date("2026-09-01T00:00:00.000Z"),
        }),
      })
    ).rejects.toThrow(ForbiddenError);
  });
});
