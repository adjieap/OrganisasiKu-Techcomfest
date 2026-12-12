import { describe, expect, it } from "vitest";
import {
  authenticateDemoAccount,
  createDemoWorkspace,
  createSeedDemoMultiStore,
  DEMO_QUICK_ACCOUNTS,
  listDemoWorkspacesForUser,
  registerDemoAccount,
  updateDemoWorkspaceSettings,
} from "@/lib/demo/demo-auth";

describe("Isolated Local Demo Auth & Multi-Workspace Store", () => {
  it("authenticates seeded accounts and isolates workspace lists per user", () => {
    const store = createSeedDemoMultiStore("2026-05-15");

    const adminAuth = authenticateDemoAccount(store, {
      email: DEMO_QUICK_ACCOUNTS.admin.email,
      password: DEMO_QUICK_ACCOUNTS.admin.password,
    });
    expect(adminAuth.ok).toBe(true);

    const badAuth = authenticateDemoAccount(store, {
      email: DEMO_QUICK_ACCOUNTS.admin.email,
      password: "wrong-password",
    });
    expect(badAuth.ok).toBe(false);

    const adminWorkspaces = listDemoWorkspacesForUser(
      store,
      DEMO_QUICK_ACCOUNTS.admin.userId
    );
    expect(adminWorkspaces).toHaveLength(2);
    expect(adminWorkspaces[0]?.canManageSettings).toBe(true);

    const memberWorkspaces = listDemoWorkspacesForUser(
      store,
      DEMO_QUICK_ACCOUNTS.member.userId
    );
    expect(memberWorkspaces).toHaveLength(1);
    expect(memberWorkspaces[0]?.role).toBe("anggota_internal");
    expect(memberWorkspaces[0]?.canManageSettings).toBe(false);
  });

  it("registers a new demo user with 0 workspaces, creates a workspace, and prevents duplicate slugs", () => {
    const store = createSeedDemoMultiStore("2026-05-15");
    const reg = registerDemoAccount(store, {
      name: "Dina Rahmawati",
      email: "dina@undip.ac.id",
      password: "password123",
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    expect(listDemoWorkspacesForUser(reg.next, reg.actor.userId)).toHaveLength(0);

    const dup = createDemoWorkspace(reg.next, reg.actor, {
      name: "HMIF Copy",
      slug: "hmif-undip",
      mode: "organization",
      description: "",
      activePeriod: "2026/2027",
    });
    expect(dup.ok).toBe(false);

    const created = createDemoWorkspace(reg.next, reg.actor, {
      name: "BEM FSM UNDIP",
      slug: "bem-fsm-undip",
      mode: "organization",
      description: "Ruang kerja BEM FSM",
      activePeriod: "2026/2027",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(created.workspace.role).toBe("admin_ketua_organisasi");
    expect(listDemoWorkspacesForUser(created.next, reg.actor.userId)).toHaveLength(1);
    // Seeded admin should NOT see the new user's workspace
    expect(
      listDemoWorkspacesForUser(created.next, DEMO_QUICK_ACCOUNTS.admin.userId).some(
        (w) => w.slug === "bem-fsm-undip"
      )
    ).toBe(false);
  });

  it("enforces admin-only workspace settings updates in demo mode", () => {
    const store = createSeedDemoMultiStore("2026-05-15");
    const hmifId = store.workspaces[0]!.id;

    const memberAttempt = updateDemoWorkspaceSettings(
      store,
      {
        userId: DEMO_QUICK_ACCOUNTS.member.userId,
        name: DEMO_QUICK_ACCOUNTS.member.name,
        email: DEMO_QUICK_ACCOUNTS.member.email,
      },
      hmifId,
      {
        name: "Unauthorized Rename",
        description: "Should fail",
        activePeriod: "2026/2027",
      }
    );
    expect(memberAttempt.ok).toBe(false);

    const adminAttempt = updateDemoWorkspaceSettings(
      store,
      {
        userId: DEMO_QUICK_ACCOUNTS.admin.userId,
        name: DEMO_QUICK_ACCOUNTS.admin.name,
        email: DEMO_QUICK_ACCOUNTS.admin.email,
      },
      hmifId,
      {
        name: "HMIF FSM UNDIP",
        description: "Deskripsi diperbarui",
        activePeriod: "2026/2027",
      }
    );
    expect(adminAttempt.ok).toBe(true);
    if (!adminAttempt.ok) return;
    expect(adminAttempt.next.workspaces[0]?.name).toBe("HMIF FSM UNDIP");
  });
});
