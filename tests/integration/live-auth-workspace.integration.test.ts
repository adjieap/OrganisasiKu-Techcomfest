import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ServerSessionResult } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db";
import {
  account as accountTable,
  session as sessionTable,
  user as userTable,
} from "@/lib/db/auth-schema";
import {
  workspace as workspaceTable,
  workspaceMember as workspaceMemberTable,
} from "@/lib/db/workspace-schema";
import {
  ConflictError,
  ForbiddenError,
  ValidationError,
} from "@/lib/errors/app-error";
import {
  createUserWorkspace,
  getAuthorizedWorkspace,
  listUserWorkspaces,
  updateAuthorizedWorkspaceSettings,
  type WorkspaceServiceDeps,
} from "@/server/services/workspace.service";
import type { WorkspaceMode } from "@/types/domain";
import {
  createLiveIntegrationContext,
  EXPECTED_INTEGRATION_DB_NAME,
  runIsolatedOriginCheckProbe,
  type LiveIntegrationContext,
} from "./harness";

/**
 * Live Neon PostgreSQL + Better Auth + Workspace Integration Suite.
 *
 * Execution requirements:
 * - Run ONLY via `RUN_LIVE_DB_TESTS=1 npm run test:integration`.
 * - Connects strictly to pooled runtime `DATABASE_URL` targeting `neondb`.
 * - Every test is self-contained with synthetic `@example.invalid` users and
 *   `it-<runId>-...` slugs tracked by exact ID BEFORE risky assertions/writes,
 *   and cleaned up in `afterEach` in FK-safe order (`workspace_member` -> `workspace` -> `user`).
 */
describe("Live Neon Integration — Identity, Workspace & Authorization", () => {
  let ctx: LiveIntegrationContext | undefined;

  beforeAll(async () => {
    ctx = await createLiveIntegrationContext();
  });

  afterEach(async () => {
    if (ctx) {
      await ctx.tracker.cleanup();
    }
  });

  afterAll(async () => {
    if (ctx) {
      await ctx.dispose();
    }
  });

  function requireCtx(): LiveIntegrationContext {
    if (!ctx) {
      throw new Error("Live integration context was not initialized.");
    }
    return ctx;
  }

  function makeServiceDeps(
    live: LiveIntegrationContext,
    session: ServerSessionResult
  ): WorkspaceServiceDeps {
    return {
      requireSession: async () => session,
      getDatabase: () => live.db,
    };
  }

  async function createTrackedWorkspace(
    live: LiveIntegrationContext,
    session: ServerSessionResult,
    params: {
      name: string;
      slugLabel: string;
      mode: WorkspaceMode;
      description?: string;
      activePeriod?: string;
    }
  ) {
    const slug = live.tracker.makeSyntheticSlug(params.slugLabel);
    const created = await createUserWorkspace(
      {
        name: params.name,
        slug,
        mode: params.mode,
        description: params.description ?? "",
        activePeriod: params.activePeriod ?? "2026/2027",
      },
      makeServiceDeps(live, session)
    );
    live.tracker.trackWorkspace(created.id);
    return created;
  }

  // =========================================================================
  // Group A: Runtime database connectivity & interactive transaction behavior
  // =========================================================================
  describe("A. Runtime pooled Neon connectivity and transactions", () => {
    it("connects via pooled DATABASE_URL to the locked neondb database", async () => {
      const live = requireCtx();
      const result = await live.db.execute(
        sql`SELECT current_database() AS db_name, 1 AS ok`
      );
      const row = result.rows[0] as { db_name?: string; ok?: number } | undefined;
      expect(row?.db_name).toBe(EXPECTED_INTEGRATION_DB_NAME);
      expect(Number(row?.ok)).toBe(1);
    });

    it("rolls back multi-table interactive transactions cleanly on error and persists committed transactions", async () => {
      const live = requireCtx();
      const owner = await live.registerSyntheticUser("tx-owner");

      // 1. Rollback probe: track IDs before transaction (safe no-op if rolled back).
      const rolledBackWorkspaceId = live.tracker.trackWorkspace(randomUUID());
      const rolledBackMembershipId = live.tracker.trackMembership(randomUUID());
      const rolledBackSlug = live.tracker.makeSyntheticSlug("tx-rollback");

      await expect(
        withTransaction(async (tx) => {
          await tx.insert(workspaceTable).values({
            id: rolledBackWorkspaceId,
            name: "Rollback Test Workspace",
            slug: rolledBackSlug,
            mode: "organization",
            description: "Must be rolled back",
            activePeriod: "2026/2027",
            createdByUserId: owner.actor.userId,
          });
          await tx.insert(workspaceMemberTable).values({
            id: rolledBackMembershipId,
            workspaceId: rolledBackWorkspaceId,
            userId: owner.actor.userId,
            role: "admin_ketua_organisasi",
            status: "active",
            invitedByUserId: null,
          });
          throw new Error("Intentional transaction rollback probe");
        }, live.db)
      ).rejects.toThrow("Intentional transaction rollback probe");

      const remainingRollbackWs = await live.db
        .select({ id: workspaceTable.id })
        .from(workspaceTable)
        .where(eq(workspaceTable.id, rolledBackWorkspaceId));
      const remainingRollbackMember = await live.db
        .select({ id: workspaceMemberTable.id })
        .from(workspaceMemberTable)
        .where(eq(workspaceMemberTable.id, rolledBackMembershipId));
      expect(remainingRollbackWs).toHaveLength(0);
      expect(remainingRollbackMember).toHaveLength(0);

      // 2. Commit probe: track ID before invoking withTransaction() (M-1).
      const committedWorkspaceId = live.tracker.trackWorkspace(randomUUID());
      const committedSlug = live.tracker.makeSyntheticSlug("tx-commit");
      await withTransaction(async (tx) => {
        await tx.insert(workspaceTable).values({
          id: committedWorkspaceId,
          name: "Committed Transaction Workspace",
          slug: committedSlug,
          mode: "organization",
          description: "Committed via withTransaction",
          activePeriod: "2026/2027",
          createdByUserId: owner.actor.userId,
        });
      }, live.db);

      const afterCommit = await live.db
        .select({ id: workspaceTable.id, slug: workspaceTable.slug })
        .from(workspaceTable)
        .where(eq(workspaceTable.id, committedWorkspaceId));
      expect(afterCommit).toHaveLength(1);
      expect(afterCommit[0]?.slug).toBe(committedSlug);
    });
  });

  // =========================================================================
  // Group B: Better Auth lifecycle & cookie/origin security against Neon
  // =========================================================================
  describe("B. Better Auth lifecycle and cookie/origin security", () => {
    it("registers a user with hashed account password and HttpOnly cookie, rejects duplicate email and bad password, signs in, retrieves session, and clears session on sign-out", async () => {
      const live = requireCtx();
      const email = live.tracker.makeSyntheticEmail("auth-flow");
      const password = `ValidPass_${live.tracker.runId}!1`;

      // 1. Registration
      const signUp = await live.authPost<{
        user?: { id: string; email: string; name: string };
      }>("/api/auth/sign-up/email", {
        name: "Auth Lifecycle User",
        email,
        password,
      });

      // M-1: Track created user immediately BEFORE any expect() assertions.
      if (signUp.body?.user?.id) {
        live.tracker.trackUser(signUp.body.user.id);
      }

      expect(signUp.status).toBe(200);
      const userId = signUp.body?.user?.id;
      expect(userId).toBeTruthy();

      // L-1: Verify HttpOnly session cookie issued on signup.
      const signUpSessionCookie = signUp.setCookies.find((c) =>
        c.startsWith("organisasiku.session_token=")
      );
      expect(signUpSessionCookie).toBeDefined();
      expect(signUpSessionCookie?.toLowerCase()).toContain("httponly");

      // Verify user & hashed credential account row in PostgreSQL (L-1).
      const dbUsers = await live.db
        .select({ id: userTable.id, email: userTable.email })
        .from(userTable)
        .where(eq(userTable.id, userId!));
      expect(dbUsers).toHaveLength(1);
      expect(dbUsers[0]?.email).toBe(email);

      const dbAccounts = await live.db
        .select({
          providerId: accountTable.providerId,
          password: accountTable.password,
        })
        .from(accountTable)
        .where(eq(accountTable.userId, userId!));
      expect(dbAccounts).toHaveLength(1);
      expect(dbAccounts[0]?.providerId).toBe("credential");
      expect(dbAccounts[0]?.password).toBeTruthy();
      expect(dbAccounts[0]?.password).not.toBe(password);

      // 2. Duplicate email rejection (Better Auth returns 422 UNPROCESSABLE_ENTITY).
      const duplicate = await live.authPost("/api/auth/sign-up/email", {
        name: "Duplicate User",
        email,
        password,
      });
      expect(duplicate.status).toBe(422);

      // 3. Incorrect password rejection (Better Auth returns 401 UNAUTHORIZED).
      const badPassword = await live.authPost("/api/auth/sign-in/email", {
        email,
        password: "WrongPassword_999!",
      });
      expect(badPassword.status).toBe(401);

      // 4. Sign-in with valid password & HttpOnly session cookie check.
      const signIn = await live.authPost<{
        user?: { id: string; email: string };
      }>("/api/auth/sign-in/email", { email, password });
      expect(signIn.status).toBe(200);
      expect(signIn.body?.user?.id).toBe(userId);
      const signInSessionCookie = signIn.setCookies.find((c) =>
        c.startsWith("organisasiku.session_token=")
      );
      expect(signInSessionCookie).toBeDefined();
      expect(signInSessionCookie?.toLowerCase()).toContain("httponly");

      // 5. Session retrieval with active cookie.
      const sessionBeforeSignOut = await live.authGet<{
        session?: { id: string; userId: string };
        user?: { id: string; email: string };
      }>("/api/auth/get-session", { cookieHeader: signIn.cookieHeader });
      expect(sessionBeforeSignOut.status).toBe(200);
      expect(sessionBeforeSignOut.body?.user?.id).toBe(userId);
      const activeSessionId = sessionBeforeSignOut.body?.session?.id;
      expect(activeSessionId).toBeTruthy();

      // 6. Sign-out emits cookie-clearing directive (Max-Age=0) & deletes DB session (L-1).
      const signOut = await live.authPost<{ success?: boolean }>(
        "/api/auth/sign-out",
        {},
        { cookieHeader: signIn.cookieHeader }
      );
      expect(signOut.status).toBe(200);
      const clearedCookie = signOut.setCookies.find((c) =>
        c.startsWith("organisasiku.session_token=")
      );
      expect(clearedCookie).toBeDefined();
      expect(clearedCookie?.toLowerCase()).toContain("max-age=0");

      const sessionAfterSignOut = await live.authGet("/api/auth/get-session", {
        cookieHeader: signIn.cookieHeader,
      });
      expect(sessionAfterSignOut.status).toBe(200);
      expect(sessionAfterSignOut.body).toBeNull();

      const dbSessions = await live.db
        .select({ id: sessionTable.id })
        .from(sessionTable)
        .where(eq(sessionTable.id, activeSessionId!));
      expect(dbSessions).toHaveLength(0);
    });

    it("rejects untrusted Origin on cookie-authenticated POST under non-test runtime mode (L-1)", async () => {
      const live = requireCtx();
      const registered = await live.registerSyntheticUser("origin-check");

      // `@better-auth/core/env` captures `NODE_ENV` once at ESM module-import time.
      // Because Vitest boots with `NODE_ENV=test`, stubbing `NODE_ENV` in-process does
      // not change `isTest()`. Run the real production `createAuth()` factory inside an
      // isolated Node.js child process booted with `NODE_ENV=development`, no forwarded
      // secrets, and a fail-closed inert DB proxy so Origin enforcement is verified genuinely.
      const probe = await runIsolatedOriginCheckProbe({
        baseURL: live.env.authEnv.BETTER_AUTH_URL,
        trustedOrigins: live.env.authEnv.BETTER_AUTH_TRUSTED_ORIGINS,
        endpointPath: "/api/auth/sign-out",
        requestOrigin: "https://untrusted.example.invalid",
        cookieHeader: registered.cookieHeader,
      });

      expect(probe.nodeEnv).toBe("development");
      expect(probe.betterAuthIsTest).toBe(false);
      expect(probe.dbTouched).toBe(false);
      expect(probe.status).toBe(403);
      expect(probe.errorCode).toBe("INVALID_ORIGIN");

      // Verify the rejected request did NOT invalidate the user's session in PostgreSQL.
      const stillValid = await live.authGet<{ user?: { id: string } }>(
        "/api/auth/get-session",
        { cookieHeader: registered.cookieHeader }
      );
      expect(stillValid.status).toBe(200);
      expect(stillValid.body?.user?.id).toBe(registered.actor.userId);
    });
  });

  // =========================================================================
  // Group C: Workspace creation, listing, conflicts & settings (split per L-2)
  // =========================================================================
  describe("C. Workspace creation, listing, slug conflicts, and settings", () => {
    it("creates an organization workspace with atomic admin_ketua_organisasi membership and persists settings updates", async () => {
      const live = requireCtx();
      const userA = await live.registerSyntheticUser("org-admin");
      const depsA = makeServiceDeps(live, userA.session);

      const orgWs = await createTrackedWorkspace(live, userA.session, {
        name: "HMIF Integration Org",
        slugLabel: "hmif-org",
        mode: "organization",
        description: "Initial org description",
        activePeriod: "2026/2027",
      });

      expect(orgWs.mode).toBe("organization");
      expect(orgWs.role).toBe("admin_ketua_organisasi");
      expect(orgWs.canManageSettings).toBe(true);

      const members = await live.db
        .select()
        .from(workspaceMemberTable)
        .where(
          and(
            eq(workspaceMemberTable.workspaceId, orgWs.id),
            eq(workspaceMemberTable.userId, userA.actor.userId)
          )
        );
      expect(members).toHaveLength(1);
      expect(members[0]?.role).toBe("admin_ketua_organisasi");
      expect(members[0]?.status).toBe("active");

      const updated = await updateAuthorizedWorkspaceSettings(
        orgWs.id,
        {
          name: "HMIF Integration Org Updated",
          description: "Updated org description",
          activePeriod: "2027/2028",
        },
        depsA
      );
      expect(updated.name).toBe("HMIF Integration Org Updated");
      expect(updated.description).toBe("Updated org description");
      expect(updated.activePeriod).toBe("2027/2028");

      const fetched = await getAuthorizedWorkspace(orgWs.id, depsA);
      expect(fetched.name).toBe("HMIF Integration Org Updated");
      expect(fetched.activePeriod).toBe("2027/2028");
    });

    it("creates an independent workspace with atomic ketua_panitia_independen membership and persists settings updates (L-2)", async () => {
      const live = requireCtx();
      const chairUser = await live.registerSyntheticUser("indep-chair");
      const chairDeps = makeServiceDeps(live, chairUser.session);

      const indepWs = await createTrackedWorkspace(live, chairUser.session, {
        name: "Panitia Independen Integration",
        slugLabel: "dies-indep",
        mode: "independent",
        description: "Standalone committee",
        activePeriod: "2026",
      });

      expect(indepWs.mode).toBe("independent");
      expect(indepWs.role).toBe("ketua_panitia_independen");
      expect(indepWs.canManageSettings).toBe(true);

      const updated = await updateAuthorizedWorkspaceSettings(
        indepWs.id,
        {
          name: "Panitia Independen Updated",
          description: "Updated standalone committee",
          activePeriod: "2026/2027",
        },
        chairDeps
      );
      expect(updated.name).toBe("Panitia Independen Updated");
      expect(updated.role).toBe("ketua_panitia_independen");

      const fetched = await getAuthorizedWorkspace(indepWs.id, chairDeps);
      expect(fetched.name).toBe("Panitia Independen Updated");
    });

    it("lists only active workspaces belonging to the authenticated actor", async () => {
      const live = requireCtx();
      const userA = await live.registerSyntheticUser("list-a");
      const userB = await live.registerSyntheticUser("list-b");

      const ws1 = await createTrackedWorkspace(live, userA.session, {
        name: "Org Workspace One",
        slugLabel: "list-one",
        mode: "organization",
      });
      const ws2 = await createTrackedWorkspace(live, userA.session, {
        name: "Independent Workspace Two",
        slugLabel: "list-two",
        mode: "independent",
      });

      const listA = await listUserWorkspaces(makeServiceDeps(live, userA.session));
      const listB = await listUserWorkspaces(makeServiceDeps(live, userB.session));

      expect(listA).toHaveLength(2);
      expect(listA.map((w) => w.id)).toEqual(
        expect.arrayContaining([ws1.id, ws2.id])
      );
      expect(listB).toHaveLength(0);
    });

    it("rejects duplicate slugs with ConflictError (PG 23505) and rejects client-supplied role fields with ValidationError", async () => {
      const live = requireCtx();
      const userA = await live.registerSyntheticUser("dup-a");
      const userB = await live.registerSyntheticUser("dup-b");
      const depsB = makeServiceDeps(live, userB.session);

      const original = await createTrackedWorkspace(live, userA.session, {
        name: "Original Unique Workspace",
        slugLabel: "dup-slug",
        mode: "organization",
      });

      await expect(
        createUserWorkspace(
          {
            name: "Duplicate Slug Attempt",
            slug: original.slug,
            mode: "organization",
          },
          depsB
        )
      ).rejects.toThrow(ConflictError);

      await expect(
        createUserWorkspace(
          {
            name: "Self Escalation Attempt",
            slug: live.tracker.makeSyntheticSlug("self-role"),
            mode: "organization",
            role: "admin_ketua_organisasi",
          },
          depsB
        )
      ).rejects.toThrow(ValidationError);
    });
  });

  // =========================================================================
  // Group D: Database-backed authorization boundaries (split per L-2)
  // =========================================================================
  describe("D. Authorization boundaries against live PostgreSQL", () => {
    it("rejects cross-user workspace read and settings modification", async () => {
      const live = requireCtx();
      const owner = await live.registerSyntheticUser("cross-owner");
      const outsider = await live.registerSyntheticUser("cross-outsider");

      const ws = await createTrackedWorkspace(live, owner.session, {
        name: "Private Org Workspace",
        slugLabel: "cross-ws",
        mode: "organization",
      });

      const outsiderDeps = makeServiceDeps(live, outsider.session);
      await expect(getAuthorizedWorkspace(ws.id, outsiderDeps)).rejects.toThrow(
        ForbiddenError
      );
      await expect(
        updateAuthorizedWorkspaceSettings(
          ws.id,
          { name: "Cross User Hack", description: "", activePeriod: "2026/2027" },
          outsiderDeps
        )
      ).rejects.toThrow(ForbiddenError);
    });

    it("grants active anggota_internal read-only workspace access while blocking settings updates", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("member-admin");
      const internalMember = await live.registerSyntheticUser("member-internal");

      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Member ReadOnly Workspace",
        slugLabel: "member-ro",
        mode: "organization",
      });

      const membershipId = live.tracker.trackMembership(randomUUID());
      await live.db.insert(workspaceMemberTable).values({
        id: membershipId,
        workspaceId: ws.id,
        userId: internalMember.actor.userId,
        role: "anggota_internal",
        status: "active",
        invitedByUserId: admin.actor.userId,
      });

      const memberDeps = makeServiceDeps(live, internalMember.session);
      const readRes = await getAuthorizedWorkspace(ws.id, memberDeps);
      expect(readRes.id).toBe(ws.id);
      expect(readRes.role).toBe("anggota_internal");
      expect(readRes.canManageSettings).toBe(false);

      await expect(
        updateAuthorizedWorkspaceSettings(
          ws.id,
          { name: "Unauthorized Edit", description: "", activePeriod: "2026/2027" },
          memberDeps
        )
      ).rejects.toThrow(ForbiddenError);
    });

    it("rejects inactive membership for read, write, and workspace listing", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("inact-admin");
      const member = await live.registerSyntheticUser("inact-member");

      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Inactive Membership Workspace",
        slugLabel: "inact-ws",
        mode: "organization",
      });

      const membershipId = live.tracker.trackMembership(randomUUID());
      await live.db.insert(workspaceMemberTable).values({
        id: membershipId,
        workspaceId: ws.id,
        userId: member.actor.userId,
        role: "anggota_internal",
        status: "inactive",
        invitedByUserId: admin.actor.userId,
      });

      const memberDeps = makeServiceDeps(live, member.session);
      await expect(getAuthorizedWorkspace(ws.id, memberDeps)).rejects.toThrow(
        ForbiddenError
      );
      await expect(
        updateAuthorizedWorkspaceSettings(
          ws.id,
          { name: "Inactive Edit", description: "", activePeriod: "2026/2027" },
          memberDeps
        )
      ).rejects.toThrow(ForbiddenError);
      expect(await listUserWorkspaces(memberDeps)).toHaveLength(0);
    });

    it("rejects revoked membership for read, write, and listing while preserving active admin updates", async () => {
      const live = requireCtx();
      const admin = await live.registerSyntheticUser("rev-admin");
      const member = await live.registerSyntheticUser("rev-member");

      const ws = await createTrackedWorkspace(live, admin.session, {
        name: "Revoked Membership Workspace",
        slugLabel: "rev-ws",
        mode: "organization",
      });

      const membershipId = live.tracker.trackMembership(randomUUID());
      await live.db.insert(workspaceMemberTable).values({
        id: membershipId,
        workspaceId: ws.id,
        userId: member.actor.userId,
        role: "anggota_internal",
        status: "revoked",
        invitedByUserId: admin.actor.userId,
      });

      const memberDeps = makeServiceDeps(live, member.session);
      await expect(getAuthorizedWorkspace(ws.id, memberDeps)).rejects.toThrow(
        ForbiddenError
      );
      await expect(
        updateAuthorizedWorkspaceSettings(
          ws.id,
          { name: "Revoked Edit", description: "", activePeriod: "2026/2027" },
          memberDeps
        )
      ).rejects.toThrow(ForbiddenError);
      expect(await listUserWorkspaces(memberDeps)).toHaveLength(0);

      const adminUpdated = await updateAuthorizedWorkspaceSettings(
        ws.id,
        {
          name: "Revoked Membership Workspace — Admin Verified",
          description: "Updated by active admin",
          activePeriod: "2026/2027",
        },
        makeServiceDeps(live, admin.session)
      );
      expect(adminUpdated.name).toBe(
        "Revoked Membership Workspace — Admin Verified"
      );
    });
  });
});
