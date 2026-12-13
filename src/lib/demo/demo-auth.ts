import {
  createWorkspaceSchema,
  getInitialCreatorRoleForMode,
  updateWorkspaceSettingsSchema,
  type CreateWorkspacePayload,
  type UpdateWorkspaceSettingsPayload,
} from "@/lib/validation/workspace";
import type {
  AuthenticatedActor,
  WorkspaceMode,
  WorkspaceRole,
} from "@/types/domain";
import type { WorkspaceSummaryDTO } from "@/types/workspace";
import { createSeedWorkspaceData, FALLBACK_REFERENCE_DATE } from "./seed";
import type { DemoActivity, DemoMember, DemoWorkspaceData } from "./types";

/**
 * ISOLATED LOCAL DEMO AUTH + MULTI-WORKSPACE STORE
 *
 * Security boundary:
 * - Used ONLY when `AppRuntimeMode === "local_demo"` in browser localStorage.
 * - NEVER imported by `src/server/*` or `src/app/api/*`.
 * - NEVER authorizes real server-side operations.
 */

export const DEMO_MULTI_STORAGE_KEY = "organisasiku:demo:multi-workspace:v1";
export const DEMO_SESSION_STORAGE_KEY = "organisasiku:demo:session:v1";

export interface DemoAccountRecord {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly password: string; // Demo-only local simulation credential
}

export interface DemoWorkspaceMembership {
  readonly userId: string;
  readonly role: WorkspaceRole;
  readonly status: "active" | "inactive" | "revoked";
}

export interface DemoWorkspaceRecord {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly slug: string;
  readonly mode: WorkspaceMode;
  readonly description: string;
  readonly activePeriod: string | null;
  readonly institution: string;
  readonly createdByUserId: string;
  readonly creatorName: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly memberships: DemoWorkspaceMembership[];
  readonly members: DemoMember[];
  readonly activities: DemoActivity[];
}

export interface DemoMultiWorkspaceStore {
  readonly schemaVersion: 1;
  readonly accounts: DemoAccountRecord[];
  readonly workspaces: DemoWorkspaceRecord[];
}

export type DemoWorkspaceView = WorkspaceSummaryDTO;

export const DEMO_QUICK_ACCOUNTS = {
  admin: {
    userId: "demo-user-nadia",
    name: "Nadia Kusuma",
    email: "nadia@hmif.undip.ac.id",
    password: "demo12345",
  },
  member: {
    userId: "demo-user-ilham",
    name: "Ilham Ramadhan",
    email: "ilham@hmif.undip.ac.id",
    password: "demo12345",
  },
} as const;

export function canDemoRoleManageSettings(
  role: WorkspaceRole,
  mode: WorkspaceMode
): boolean {
  return mode === "organization"
    ? role === "admin_ketua_organisasi"
    : role === "ketua_panitia_independen";
}

export function createSeedDemoMultiStore(
  referenceDate: string = FALLBACK_REFERENCE_DATE
): DemoMultiWorkspaceStore {
  const hmifSeed = createSeedWorkspaceData(referenceDate);
  const createdIso = `${referenceDate}T02:00:00.000Z`;

  const hmifWorkspace: DemoWorkspaceRecord = {
    id: "ws-demo-hmif-undip",
    name: hmifSeed.organization.name,
    shortName: hmifSeed.organization.shortName,
    slug: "hmif-undip",
    mode: "organization",
    description:
      "Ruang kerja operasional Himpunan Mahasiswa Informatika FSM UNDIP untuk koordinasi program kerja, kepanitiaan, tugas, dan tautan dokumen.",
    activePeriod: hmifSeed.organization.activePeriod,
    institution: hmifSeed.organization.institution,
    createdByUserId: DEMO_QUICK_ACCOUNTS.admin.userId,
    creatorName: DEMO_QUICK_ACCOUNTS.admin.name,
    createdAt: createdIso,
    updatedAt: createdIso,
    memberships: [
      {
        userId: DEMO_QUICK_ACCOUNTS.admin.userId,
        role: "admin_ketua_organisasi",
        status: "active",
      },
      {
        userId: DEMO_QUICK_ACCOUNTS.member.userId,
        role: "anggota_internal",
        status: "active",
      },
    ],
    members: hmifSeed.members,
    activities: hmifSeed.activities,
  };

  const independentWorkspace: DemoWorkspaceRecord = {
    id: "ws-demo-dies-natalis-2026",
    name: "Panitia Dies Natalis Informatika 2026",
    shortName: "Dies Natalis IF",
    slug: "dies-natalis-if-2026",
    mode: "independent",
    description:
      "Ruang kerja kepanitiaan independen untuk perayaan puncak Dies Natalis Informatika tanpa terikat arsip organisasi induk.",
    activePeriod: "2026",
    institution: "Kepanitiaan Independen · FSM UNDIP",
    createdByUserId: DEMO_QUICK_ACCOUNTS.admin.userId,
    creatorName: DEMO_QUICK_ACCOUNTS.admin.name,
    createdAt: createdIso,
    updatedAt: createdIso,
    memberships: [
      {
        userId: DEMO_QUICK_ACCOUNTS.admin.userId,
        role: "ketua_panitia_independen",
        status: "active",
      },
    ],
    members: hmifSeed.members.slice(0, 5),
    activities: [
      {
        id: "act-dies-malam-puncak",
        title: "Malam Puncak & Pameran Karya Dies Natalis",
        period: "2026",
        description:
          "Pameran proyek mahasiswa, temu alumni, dan malam penghargaan komunitas Informatika.",
        location: "Student Center UNDIP, Tembalang",
        status: "active",
        startDate: referenceDate,
        endDate: referenceDate,
        chairName: "Nadia Kusuma",
        externalMemberIds: [],
        divisions: [
          {
            id: "div-dies-acara",
            name: "Acara & Kurasi Pameran",
            coordinatorMemberId: "mem-dina",
            memberIds: ["mem-nadia", "mem-dina"],
          },
          {
            id: "div-dies-logistik",
            name: "Logistik & Panggung",
            coordinatorMemberId: "mem-rafi",
            memberIds: ["mem-rafi", "mem-salsa"],
          },
        ],
        tasks: [
          {
            id: "tsk-dies-1",
            divisionId: "div-dies-acara",
            title: "Kurasi 15 tim pameran karya mahasiswa",
            assigneeName: "Dina Rahmawati",
            dueDate: referenceDate,
            status: "done",
          },
          {
            id: "tsk-dies-2",
            divisionId: "div-dies-logistik",
            title: "Konfirmasi layout booth dan daya listrik gedung",
            assigneeName: "Rafi Pratama",
            dueDate: referenceDate,
            status: "in_progress",
          },
        ],
        documents: [
          {
            id: "doc-dies-1",
            title: "Proposal Induk Dies Natalis Informatika 2026",
            category: "Proposal",
            url: "https://drive.google.com/file/d/demo-dies-natalis-proposal/view",
            visibility: "Seluruh Panitia",
            updatedAt: referenceDate,
          },
        ],
      },
    ],
  };

  return {
    schemaVersion: 1,
    accounts: [DEMO_QUICK_ACCOUNTS.admin, DEMO_QUICK_ACCOUNTS.member],
    workspaces: [hmifWorkspace, independentWorkspace],
  };
}

export function loadDemoMultiStore(
  storage: Pick<Storage, "getItem"> | null | undefined,
  referenceDate: string = FALLBACK_REFERENCE_DATE
): DemoMultiWorkspaceStore {
  if (!storage) return createSeedDemoMultiStore(referenceDate);
  try {
    const raw = storage.getItem(DEMO_MULTI_STORAGE_KEY);
    if (!raw) return createSeedDemoMultiStore(referenceDate);
    const parsed = JSON.parse(raw) as Partial<DemoMultiWorkspaceStore>;
    if (
      parsed &&
      parsed.schemaVersion === 1 &&
      Array.isArray(parsed.accounts) &&
      Array.isArray(parsed.workspaces)
    ) {
      return parsed as DemoMultiWorkspaceStore;
    }
  } catch {
    // Fall back to fresh seed on corrupted local demo state.
  }
  return createSeedDemoMultiStore(referenceDate);
}

export function saveDemoMultiStore(
  storage: Pick<Storage, "setItem"> | null | undefined,
  store: DemoMultiWorkspaceStore
): void {
  if (!storage) return;
  try {
    storage.setItem(DEMO_MULTI_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore localStorage quota/privacy restrictions.
  }
}

export function loadDemoSessionUser(
  storage: Pick<Storage, "getItem"> | null | undefined,
  store: DemoMultiWorkspaceStore
): AuthenticatedActor | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(DEMO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userId?: string };
    const account = store.accounts.find((a) => a.userId === parsed.userId);
    if (!account) return null;
    return {
      userId: account.userId,
      name: account.name,
      email: account.email,
    };
  } catch {
    return null;
  }
}

export function saveDemoSessionUser(
  storage: Pick<Storage, "setItem" | "removeItem"> | null | undefined,
  userId: string | null
): void {
  if (!storage) return;
  try {
    if (!userId) {
      storage.removeItem(DEMO_SESSION_STORAGE_KEY);
    } else {
      storage.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify({ userId }));
    }
  } catch {
    // Ignore storage error.
  }
}

export function listDemoWorkspacesForUser(
  store: DemoMultiWorkspaceStore,
  userId: string
): DemoWorkspaceView[] {
  const result: DemoWorkspaceView[] = [];
  for (const ws of store.workspaces) {
    const membership = ws.memberships.find(
      (m) => m.userId === userId && m.status === "active"
    );
    if (!membership) continue;
    result.push({
      id: ws.id,
      name: ws.name,
      slug: ws.slug,
      mode: ws.mode,
      description: ws.description,
      activePeriod: ws.activePeriod,
      role: membership.role,
      canManageSettings: canDemoRoleManageSettings(membership.role, ws.mode),
      activeMemberCount: ws.members.length,
      createdByUserId: ws.createdByUserId,
      creatorName: ws.creatorName,
      createdAt: ws.createdAt,
      updatedAt: ws.updatedAt,
    });
  }
  return result;
}

export function registerDemoAccount(
  store: DemoMultiWorkspaceStore,
  input: { name: string; email: string; password: string }
): { ok: true; next: DemoMultiWorkspaceStore; actor: AuthenticatedActor } | { ok: false; error: string } {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (name.length < 2) {
    return { ok: false, error: "Nama lengkap minimal 2 karakter." };
  }
  if (!email.includes("@")) {
    return { ok: false, error: "Masukkan alamat email yang valid." };
  }
  if (input.password.length < 8) {
    return { ok: false, error: "Kata sandi minimal 8 karakter." };
  }
  if (store.accounts.some((acc) => acc.email.toLowerCase() === email)) {
    return { ok: false, error: "Email tersebut sudah terdaftar di data demo lokal." };
  }

  const userId = `demo-user-${Date.now().toString(36)}`;
  const newAccount: DemoAccountRecord = {
    userId,
    name,
    email,
    password: input.password,
  };

  return {
    ok: true,
    next: {
      ...store,
      accounts: [...store.accounts, newAccount],
    },
    actor: { userId, name, email },
  };
}

export function authenticateDemoAccount(
  store: DemoMultiWorkspaceStore,
  input: { email: string; password: string }
): { ok: true; actor: AuthenticatedActor } | { ok: false; error: string } {
  const email = input.email.trim().toLowerCase();
  const match = store.accounts.find(
    (acc) => acc.email.toLowerCase() === email && acc.password === input.password
  );
  if (!match) {
    return { ok: false, error: "Email atau kata sandi tidak sesuai." };
  }
  return {
    ok: true,
    actor: {
      userId: match.userId,
      name: match.name,
      email: match.email,
    },
  };
}

export function createDemoWorkspace(
  store: DemoMultiWorkspaceStore,
  actor: AuthenticatedActor,
  rawInput: CreateWorkspacePayload
): { ok: true; next: DemoMultiWorkspaceStore; workspace: DemoWorkspaceView } | { ok: false; error: string } {
  const parsed = createWorkspaceSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data ruang kerja tidak valid.",
    };
  }
  const input = parsed.data;
  if (store.workspaces.some((w) => w.slug === input.slug)) {
    return {
      ok: false,
      error: "Slug ruang kerja sudah digunakan. Pilih slug yang berbeda.",
    };
  }

  const role = getInitialCreatorRoleForMode(input.mode);
  const nowIso = new Date().toISOString();
  const id = `ws-demo-${input.slug}-${Date.now().toString(36).slice(-4)}`;
  const shortName =
    input.name.length > 22 ? `${input.name.slice(0, 20).trim()}…` : input.name;

  const newRecord: DemoWorkspaceRecord = {
    id,
    name: input.name,
    shortName,
    slug: input.slug,
    mode: input.mode,
    description: input.description,
    activePeriod: input.activePeriod,
    institution:
      input.mode === "independent"
        ? "Kepanitiaan Independen"
        : "Organisasi Mahasiswa",
    createdByUserId: actor.userId,
    creatorName: actor.name,
    createdAt: nowIso,
    updatedAt: nowIso,
    memberships: [
      {
        userId: actor.userId,
        role,
        status: "active",
      },
    ],
    members: [
      {
        id: `mem-${actor.userId}`,
        name: actor.name,
        nim: "—",
        department:
          input.mode === "independent" ? "Pimpinan Kepanitiaan" : "Pengurus Inti",
        role:
          input.mode === "independent"
            ? "Ketua panitia"
            : "Admin/ketua organisasi",
        isExternal: false,
      },
    ],
    activities: [],
  };

  return {
    ok: true,
    next: {
      ...store,
      workspaces: [...store.workspaces, newRecord],
    },
    workspace: {
      id: newRecord.id,
      name: newRecord.name,
      slug: newRecord.slug,
      mode: newRecord.mode,
      description: newRecord.description,
      activePeriod: newRecord.activePeriod,
      role,
      canManageSettings: canDemoRoleManageSettings(role, newRecord.mode),
      activeMemberCount: newRecord.members.length,
      createdByUserId: newRecord.createdByUserId,
      creatorName: newRecord.creatorName,
      createdAt: newRecord.createdAt,
      updatedAt: newRecord.updatedAt,
    },
  };
}

export function updateDemoWorkspaceSettings(
  store: DemoMultiWorkspaceStore,
  actor: AuthenticatedActor,
  workspaceId: string,
  rawInput: UpdateWorkspaceSettingsPayload
): { ok: true; next: DemoMultiWorkspaceStore } | { ok: false; error: string } {
  const parsed = updateWorkspaceSettingsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Pengaturan tidak valid.",
    };
  }
  const target = store.workspaces.find((w) => w.id === workspaceId);
  if (!target) {
    return { ok: false, error: "Ruang kerja tidak ditemukan." };
  }
  const membership = target.memberships.find(
    (m) => m.userId === actor.userId && m.status === "active"
  );
  if (!membership || !canDemoRoleManageSettings(membership.role, target.mode)) {
    return {
      ok: false,
      error: "Anda tidak memiliki izin admin untuk mengubah pengaturan ruang kerja ini.",
    };
  }

  const input = parsed.data;
  const nowIso = new Date().toISOString();

  return {
    ok: true,
    next: {
      ...store,
      workspaces: store.workspaces.map((ws) =>
        ws.id === workspaceId
          ? {
              ...ws,
              name: input.name,
              shortName:
                input.name.length > 22
                  ? `${input.name.slice(0, 20).trim()}…`
                  : input.name,
              description: input.description,
              activePeriod: input.activePeriod,
              updatedAt: nowIso,
            }
          : ws
      ),
    },
  };
}

export function toLegacyDemoWorkspaceData(
  record: DemoWorkspaceRecord,
  actor: AuthenticatedActor
): DemoWorkspaceData {
  const membership = record.memberships.find((m) => m.userId === actor.userId);
  const roleLabelMap: Record<WorkspaceRole, DemoWorkspaceData["organization"]["currentOperatorRole"]> = {
    admin_ketua_organisasi: "Admin/ketua organisasi",
    ketua_panitia_independen: "Ketua panitia",
    anggota_internal: "Anggota internal",
  };

  return {
    schemaVersion: 1,
    organization: {
      id: record.id,
      name: record.name,
      shortName: record.shortName,
      institution: record.institution,
      activePeriod: record.activePeriod ?? "2026/2027",
      currentOperatorName: actor.name,
      currentOperatorRole: membership
        ? roleLabelMap[membership.role]
        : "Anggota internal",
    },
    members: record.members,
    activities: record.activities,
  };
}
