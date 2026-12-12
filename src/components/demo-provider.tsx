"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  apiCreateWorkspace,
  apiUpdateWorkspaceSettings,
  authSignInEmail,
  authSignOut,
  authSignUpEmail,
  ClientApiError,
  fetchServerSession,
} from "@/lib/auth/client";
import {
  addDocumentLinkInWorkspace,
  addTaskInWorkspace,
  createActivityInWorkspace,
  createSeedWorkspaceData,
  deleteActivityInWorkspace,
  FALLBACK_REFERENCE_DATE,
  getLocalTodayIso,
  updateActivityInWorkspace,
  updateActivityStatusInWorkspace,
  updateTaskStatusInWorkspace,
  type CreateActivityInput,
  type CreateDocumentLinkInput,
  type CreateTaskInput,
  type DemoActivity,
  type DemoActivityStatus,
  type DemoTaskStatus,
  type DemoWorkspaceData,
  type UpdateActivityInput,
} from "@/lib/demo";
import {
  authenticateDemoAccount,
  createDemoWorkspace,
  createSeedDemoMultiStore,
  DEMO_QUICK_ACCOUNTS,
  listDemoWorkspacesForUser,
  loadDemoMultiStore,
  loadDemoSessionUser,
  registerDemoAccount,
  saveDemoMultiStore,
  saveDemoSessionUser,
  toLegacyDemoWorkspaceData,
  updateDemoWorkspaceSettings,
  type DemoMultiWorkspaceStore,
} from "@/lib/demo/demo-auth";
import type {
  CreateWorkspacePayload,
  UpdateWorkspaceSettingsPayload,
} from "@/lib/validation/workspace";
import type { AuthenticatedActor, DomainRole } from "@/types/domain";
import type { WorkspaceSummaryDTO } from "@/types/workspace";

export const ACTIVE_WORKSPACE_HINT_KEY = "organisasiku:selected-workspace:v1";

export const DOMAIN_ROLE_LABELS: Record<DomainRole, string> = {
  admin_ketua_organisasi: "Admin / Ketua Organisasi",
  ketua_panitia: "Ketua Panitia",
  koordinator_divisi: "Koordinator Divisi",
  anggota_internal: "Anggota Internal",
  panitia_eksternal: "Panitia Eksternal",
  ketua_panitia_independen: "Ketua Panitia Independen",
};

export interface InitialServerBootstrap {
  readonly runtimeMode: "production_auth" | "local_demo";
  readonly authenticated: boolean;
  readonly user: AuthenticatedActor | null;
  readonly expiresAt: string | null;
  readonly workspaces: WorkspaceSummaryDTO[];
  readonly configError: string | null;
}

export type SessionLifecycleStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "config_error";

export interface RefreshSessionResult {
  readonly authenticated: boolean;
  readonly error?: string;
}

export type AuthActionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string };

/**
 * Executes a production email auth action (`signIn` or `signUp`), refreshes
 * the server session, and returns `{ ok: true }` ONLY when the refreshed
 * session explicitly confirms `authenticated === true`.
 */
export async function executeProductionAuthAction(options: {
  readonly authenticate: () => Promise<void>;
  readonly refreshSession: () => Promise<RefreshSessionResult>;
  readonly unauthenticatedErrorMessage: string;
  readonly fallbackErrorMessage: string;
}): Promise<AuthActionResult> {
  try {
    await options.authenticate();
    const refreshed = await options.refreshSession();
    if (!refreshed.authenticated) {
      return {
        ok: false,
        error: refreshed.error ?? options.unauthenticatedErrorMessage,
      };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : options.fallbackErrorMessage,
    };
  }
}

const SAFE_SIGN_OUT_ERROR_MESSAGE =
  "Gagal keluar dari akun. Sesi Anda mungkin masih aktif — coba kembali beberapa saat lagi.";

/**
 * Executes a production sign-out request, clearing client auth state and
 * showing the success toast ONLY after server sign-out succeeds (or returns 401).
 * On HTTP 500, network failure, or unexpected errors, preserves authenticated
 * client state, emits a safe error toast, and returns `{ ok: false, error }`
 * without throwing an unhandled rejection.
 */
export async function executeProductionSignOut(options: {
  readonly requestSignOut: () => Promise<void>;
  readonly clearClientSession: () => void;
  readonly showToast: (message: string) => void;
}): Promise<AuthActionResult> {
  try {
    await options.requestSignOut();
  } catch (error) {
    if (error instanceof ClientApiError && error.status === 401) {
      options.clearClientSession();
      options.showToast("Anda telah keluar dari akun.");
      return { ok: true };
    }
    const safeError =
      error instanceof ClientApiError && error.status < 500 && error.message
        ? error.message
        : SAFE_SIGN_OUT_ERROR_MESSAGE;
    options.showToast(safeError);
    return {
      ok: false,
      error: safeError,
    };
  }

  options.clearClientSession();
  options.showToast("Anda telah keluar dari akun.");
  return { ok: true };
}

interface AppSessionContextValue {
  // Mode & Auth State
  runtimeMode: "production_auth" | "local_demo";
  sessionStatus: SessionLifecycleStatus;
  configError: string | null;
  sessionExpired: boolean;
  user: AuthenticatedActor | null;
  sessionExpiresAt: string | null;

  // Multi-workspace state
  workspaces: WorkspaceSummaryDTO[];
  activeWorkspace: WorkspaceSummaryDTO | null;
  selectWorkspace: (workspaceId: string) => void;
  createWorkspace: (
    payload: CreateWorkspacePayload
  ) => Promise<{ ok: true; workspace: WorkspaceSummaryDTO } | { ok: false; error: string }>;
  updateActiveWorkspaceSettings: (
    payload: UpdateWorkspaceSettingsPayload
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  refreshSession: () => Promise<RefreshSessionResult>;

  // Auth actions
  signIn: (input: {
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  signUp: (input: {
    name: string;
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
  signInDemoQuick: (account: "admin" | "member") => void;

  // Existing workspace operational data projection (Dashboard, Kegiatan, Detail)
  data: DemoWorkspaceData;
  referenceDate: string;
  isHydrated: boolean;
  toastMessage: string | null;
  dismissToast: () => void;
  createActivity: (input: CreateActivityInput) => DemoActivity;
  updateActivity: (activityId: string, input: UpdateActivityInput) => void;
  updateActivityStatus: (activityId: string, status: DemoActivityStatus) => void;
  deleteActivity: (activityId: string) => void;
  updateTaskStatus: (
    activityId: string,
    taskId: string,
    status: DemoTaskStatus
  ) => void;
  addTask: (activityId: string, input: CreateTaskInput) => void;
  addDocumentLink: (activityId: string, input: CreateDocumentLinkInput) => void;
  resetDemoData: () => void;
}

const AppSessionContext = createContext<AppSessionContextValue | null>(null);

const INITIAL_FALLBACK_DATA = createSeedWorkspaceData(FALLBACK_REFERENCE_DATE);

function readWorkspaceHint(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ACTIVE_WORKSPACE_HINT_KEY);
  } catch {
    return null;
  }
}

function writeWorkspaceHint(workspaceId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!workspaceId) {
      window.localStorage.removeItem(ACTIVE_WORKSPACE_HINT_KEY);
    } else {
      window.localStorage.setItem(ACTIVE_WORKSPACE_HINT_KEY, workspaceId);
    }
  } catch {
    // Ignore storage error.
  }
}

function buildProductionWorkspaceProjection(
  ws: WorkspaceSummaryDTO | null,
  actor: AuthenticatedActor | null
): DemoWorkspaceData {
  if (!ws || !actor) {
    return {
      schemaVersion: 1,
      organization: {
        id: "none",
        name: "OrganisasiKu",
        shortName: "OrganisasiKu",
        institution: "",
        activePeriod: "2026/2027",
        currentOperatorName: actor?.name ?? "Pengguna",
        currentOperatorRole: "Anggota internal",
      },
      members: [],
      activities: [],
    };
  }
  return {
    schemaVersion: 1,
    organization: {
      id: ws.id,
      name: ws.name,
      shortName: ws.name.length > 22 ? `${ws.name.slice(0, 20).trim()}…` : ws.name,
      institution:
        ws.mode === "independent"
          ? "Kepanitiaan Independen"
          : "Organisasi Mahasiswa",
      activePeriod: ws.activePeriod ?? "—",
      currentOperatorName: actor.name,
      currentOperatorRole:
        ws.role === "admin_ketua_organisasi"
          ? "Admin/ketua organisasi"
          : ws.role === "ketua_panitia_independen"
            ? "Ketua panitia"
            : "Anggota internal",
    },
    members: [
      {
        id: actor.userId,
        name: actor.name,
        nim: "—",
        department: DOMAIN_ROLE_LABELS[ws.role],
        role:
          ws.role === "admin_ketua_organisasi"
            ? "Admin/ketua organisasi"
            : ws.role === "ketua_panitia_independen"
              ? "Ketua panitia"
              : "Anggota internal",
        isExternal: false,
      },
    ],
    activities: [],
  };
}

export function DemoProvider({
  initialBootstrap,
  children,
}: {
  initialBootstrap: InitialServerBootstrap;
  children: ReactNode;
}) {
  const runtimeMode = initialBootstrap.runtimeMode;

  const [sessionStatus, setSessionStatus] = useState<SessionLifecycleStatus>(() => {
    if (runtimeMode === "production_auth") {
      if (initialBootstrap.configError) return "config_error";
      return initialBootstrap.authenticated ? "authenticated" : "unauthenticated";
    }
    return "loading";
  });

  const [configError, setConfigError] = useState<string | null>(
    initialBootstrap.configError
  );
  const [sessionExpired, setSessionExpired] = useState(false);
  const [user, setUser] = useState<AuthenticatedActor | null>(
    initialBootstrap.user
  );
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(
    initialBootstrap.expiresAt
  );
  const [prodWorkspaces, setProdWorkspaces] = useState<WorkspaceSummaryDTO[]>(
    initialBootstrap.workspaces
  );
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(
    initialBootstrap.workspaces[0]?.id ?? null
  );

  // Isolated Local Demo state (used ONLY when runtimeMode === "local_demo")
  const [demoStore, setDemoStore] = useState<DemoMultiWorkspaceStore>(() =>
    createSeedDemoMultiStore(FALLBACK_REFERENCE_DATE)
  );
  const [referenceDate, setReferenceDate] = useState<string>(
    FALLBACK_REFERENCE_DATE
  );
  const [isHydrated, setIsHydrated] = useState<boolean>(
    runtimeMode === "production_auth"
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  // Client hydration
  useEffect(() => {
    const today = getLocalTodayIso();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReferenceDate(today);

    if (runtimeMode === "production_auth") {
      const hint = readWorkspaceHint();
      if (hint && initialBootstrap.workspaces.some((w) => w.id === hint)) {
        setSelectedWorkspaceId(hint);
      } else {
        const fallbackId = initialBootstrap.workspaces[0]?.id ?? null;
        setSelectedWorkspaceId(fallbackId);
        writeWorkspaceHint(fallbackId);
      }
      setIsHydrated(true);
      return;
    }

    // Explicit local_demo hydration
    const loadedStore = loadDemoMultiStore(window.localStorage, today);
    saveDemoMultiStore(window.localStorage, loadedStore);
    const demoUser = loadDemoSessionUser(window.localStorage, loadedStore);
    setDemoStore(loadedStore);

    if (demoUser) {
      setUser(demoUser);
      setSessionStatus("authenticated");
      const accessible = listDemoWorkspacesForUser(loadedStore, demoUser.userId);
      const hint = readWorkspaceHint();
      const validId =
        hint && accessible.some((w) => w.id === hint)
          ? hint
          : (accessible[0]?.id ?? null);
      setSelectedWorkspaceId(validId);
      writeWorkspaceHint(validId);
    } else {
      setUser(null);
      setSessionStatus("unauthenticated");
      setSelectedWorkspaceId(null);
    }
    setIsHydrated(true);
  }, [runtimeMode, initialBootstrap.workspaces]);

  const workspaces: WorkspaceSummaryDTO[] = useMemo(() => {
    if (runtimeMode === "production_auth") {
      return prodWorkspaces;
    }
    if (!user) return [];
    return listDemoWorkspacesForUser(demoStore, user.userId);
  }, [runtimeMode, prodWorkspaces, demoStore, user]);

  const activeWorkspace: WorkspaceSummaryDTO | null = useMemo(() => {
    if (workspaces.length === 0) return null;
    if (selectedWorkspaceId) {
      const match = workspaces.find((w) => w.id === selectedWorkspaceId);
      if (match) return match;
    }
    return workspaces[0] ?? null;
  }, [workspaces, selectedWorkspaceId]);

  const handleUnauthorizedError = useCallback(() => {
    setUser(null);
    setProdWorkspaces([]);
    setSelectedWorkspaceId(null);
    writeWorkspaceHint(null);
    setSessionExpiresAt(null);
    setSessionExpired(true);
    setSessionStatus("unauthenticated");
  }, []);

  const refreshSession = useCallback(async (): Promise<RefreshSessionResult> => {
    if (runtimeMode === "local_demo") {
      const today = getLocalTodayIso();
      const loadedStore = loadDemoMultiStore(window.localStorage, today);
      const demoUser = loadDemoSessionUser(window.localStorage, loadedStore);
      setDemoStore(loadedStore);
      setUser(demoUser);
      setSessionStatus(demoUser ? "authenticated" : "unauthenticated");
      return { authenticated: Boolean(demoUser) };
    }

    try {
      const result = await fetchServerSession();
      setConfigError(null);
      if (!result.authenticated || !result.user) {
        setUser(null);
        setProdWorkspaces([]);
        setSelectedWorkspaceId(null);
        setSessionExpiresAt(null);
        setSessionStatus("unauthenticated");
        return { authenticated: false };
      }
      setSessionExpired(false);
      setUser(result.user);
      setSessionExpiresAt(result.expiresAt);
      setProdWorkspaces(result.workspaces);
      setSessionStatus("authenticated");
      setSelectedWorkspaceId((prev) => {
        const hint = prev ?? readWorkspaceHint();
        if (hint && result.workspaces.some((w) => w.id === hint)) {
          writeWorkspaceHint(hint);
          return hint;
        }
        const firstId = result.workspaces[0]?.id ?? null;
        writeWorkspaceHint(firstId);
        return firstId;
      });
      return { authenticated: true };
    } catch (error) {
      if (error instanceof ClientApiError && error.status === 401) {
        handleUnauthorizedError();
        return { authenticated: false };
      }
      const message =
        error instanceof Error
          ? error.message
          : "Konfigurasi autentikasi server gagal dimuat.";
      setConfigError(message);
      setSessionStatus("config_error");
      return { authenticated: false, error: message };
    }
  }, [runtimeMode, handleUnauthorizedError]);

  // Monitor production session expiry client-side
  useEffect(() => {
    if (runtimeMode !== "production_auth" || !sessionExpiresAt) return;
    const msRemaining = new Date(sessionExpiresAt).getTime() - Date.now();
    if (msRemaining <= 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      handleUnauthorizedError();
      return;
    }
    // Cap timeout safely below 32-bit timer max
    const waitMs = Math.min(msRemaining + 1000, 2_147_000_000);
    const timer = window.setTimeout(() => {
      void refreshSession();
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, [runtimeMode, sessionExpiresAt, handleUnauthorizedError, refreshSession]);

  const selectWorkspace = useCallback(
    (workspaceId: string) => {
      const target = workspaces.find((w) => w.id === workspaceId);
      if (!target) {
        showToast("Ruang kerja yang diminta tidak tersedia untuk akun Anda.");
        return;
      }
      setSelectedWorkspaceId(target.id);
      writeWorkspaceHint(target.id);
      showToast(`Beralih ke ruang kerja "${target.name}".`);
    },
    [workspaces, showToast]
  );

  const signIn = useCallback(
    async (input: { email: string; password: string }) => {
      if (runtimeMode === "local_demo") {
        const res = authenticateDemoAccount(demoStore, input);
        if (!res.ok) return res;
        saveDemoSessionUser(window.localStorage, res.actor.userId);
        setUser(res.actor);
        setSessionExpired(false);
        setSessionStatus("authenticated");
        const accessible = listDemoWorkspacesForUser(demoStore, res.actor.userId);
        const firstId = accessible[0]?.id ?? null;
        setSelectedWorkspaceId(firstId);
        writeWorkspaceHint(firstId);
        showToast(`Selamat datang kembali, ${res.actor.name}.`);
        return { ok: true as const };
      }

      return executeProductionAuthAction({
        authenticate: () =>
          authSignInEmail({
            email: input.email.trim(),
            password: input.password,
          }),
        refreshSession,
        unauthenticatedErrorMessage:
          "Sesi autentikasi gagal diverifikasi. Pastikan cookie browser aktif lalu coba masuk kembali.",
        fallbackErrorMessage:
          "Gagal masuk. Periksa email dan kata sandi Anda.",
      });
    },
    [runtimeMode, demoStore, refreshSession, showToast]
  );

  const signUp = useCallback(
    async (input: { name: string; email: string; password: string }) => {
      if (runtimeMode === "local_demo") {
        const res = registerDemoAccount(demoStore, input);
        if (!res.ok) return res;
        saveDemoMultiStore(window.localStorage, res.next);
        saveDemoSessionUser(window.localStorage, res.actor.userId);
        setDemoStore(res.next);
        setUser(res.actor);
        setSessionExpired(false);
        setSessionStatus("authenticated");
        setSelectedWorkspaceId(null);
        writeWorkspaceHint(null);
        showToast(`Akun demo "${res.actor.name}" dibuat. Lanjutkan membuat ruang kerja.`);
        return { ok: true as const };
      }

      return executeProductionAuthAction({
        authenticate: () =>
          authSignUpEmail({
            name: input.name.trim(),
            email: input.email.trim(),
            password: input.password,
          }),
        refreshSession,
        unauthenticatedErrorMessage:
          "Akun diproses, tetapi sesi autentikasi belum aktif. Silakan masuk kembali atau periksa pengaturan cookie browser.",
        fallbackErrorMessage: "Gagal mendaftar. Periksa data akun Anda.",
      });
    },
    [runtimeMode, demoStore, refreshSession, showToast]
  );

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    if (runtimeMode === "local_demo") {
      saveDemoSessionUser(window.localStorage, null);
      setUser(null);
      setSelectedWorkspaceId(null);
      writeWorkspaceHint(null);
      setSessionExpired(false);
      setSessionStatus("unauthenticated");
      showToast("Anda telah keluar dari sesi demo.");
      return { ok: true };
    }

    return executeProductionSignOut({
      requestSignOut: authSignOut,
      clearClientSession: () => {
        setUser(null);
        setProdWorkspaces([]);
        setSelectedWorkspaceId(null);
        writeWorkspaceHint(null);
        setSessionExpiresAt(null);
        setSessionExpired(false);
        setSessionStatus("unauthenticated");
      },
      showToast,
    });
  }, [runtimeMode, showToast]);

  const signInDemoQuick = useCallback(
    (account: "admin" | "member") => {
      if (runtimeMode !== "local_demo") return;
      const preset = DEMO_QUICK_ACCOUNTS[account];
      const match = demoStore.accounts.find((a) => a.userId === preset.userId);
      const actor: AuthenticatedActor = match
        ? { userId: match.userId, name: match.name, email: match.email }
        : { userId: preset.userId, name: preset.name, email: preset.email };
      saveDemoSessionUser(window.localStorage, actor.userId);
      setUser(actor);
      setSessionExpired(false);
      setSessionStatus("authenticated");
      const accessible = listDemoWorkspacesForUser(demoStore, actor.userId);
      const firstId = accessible[0]?.id ?? null;
      setSelectedWorkspaceId(firstId);
      writeWorkspaceHint(firstId);
      showToast(`Masuk ke Mode Demo sebagai ${actor.name}.`);
    },
    [runtimeMode, demoStore, showToast]
  );

  const createWorkspace = useCallback(
    async (payload: CreateWorkspacePayload) => {
      if (!user) {
        return { ok: false as const, error: "Anda harus masuk terlebih dahulu." };
      }

      if (runtimeMode === "local_demo") {
        const res = createDemoWorkspace(demoStore, user, payload);
        if (!res.ok) return res;
        saveDemoMultiStore(window.localStorage, res.next);
        setDemoStore(res.next);
        setSelectedWorkspaceId(res.workspace.id);
        writeWorkspaceHint(res.workspace.id);
        showToast(`Ruang kerja "${res.workspace.name}" berhasil dibuat.`);
        return { ok: true as const, workspace: res.workspace };
      }

      try {
        const created = await apiCreateWorkspace(payload);
        setProdWorkspaces((prev) => [...prev, created]);
        setSelectedWorkspaceId(created.id);
        writeWorkspaceHint(created.id);
        showToast(`Ruang kerja "${created.name}" berhasil dibuat.`);
        return { ok: true as const, workspace: created };
      } catch (error) {
        if (error instanceof ClientApiError && error.status === 401) {
          handleUnauthorizedError();
          return {
            ok: false as const,
            error: "Sesi Anda telah berakhir. Silakan masuk kembali.",
          };
        }
        return {
          ok: false as const,
          error:
            error instanceof Error ? error.message : "Gagal membuat ruang kerja.",
        };
      }
    },
    [runtimeMode, user, demoStore, showToast, handleUnauthorizedError]
  );

  const updateActiveWorkspaceSettings = useCallback(
    async (payload: UpdateWorkspaceSettingsPayload) => {
      if (!user || !activeWorkspace) {
        return { ok: false as const, error: "Ruang kerja aktif tidak ditemukan." };
      }

      if (runtimeMode === "local_demo") {
        const res = updateDemoWorkspaceSettings(
          demoStore,
          user,
          activeWorkspace.id,
          payload
        );
        if (!res.ok) return res;
        saveDemoMultiStore(window.localStorage, res.next);
        setDemoStore(res.next);
        showToast("Pengaturan ruang kerja tersimpan.");
        return { ok: true as const };
      }

      try {
        const updated = await apiUpdateWorkspaceSettings(
          activeWorkspace.id,
          payload
        );
        setProdWorkspaces((prev) =>
          prev.map((ws) => (ws.id === updated.id ? updated : ws))
        );
        showToast("Pengaturan ruang kerja tersimpan.");
        return { ok: true as const };
      } catch (error) {
        if (error instanceof ClientApiError && error.status === 401) {
          handleUnauthorizedError();
          return {
            ok: false as const,
            error: "Sesi Anda telah berakhir. Silakan masuk kembali.",
          };
        }
        return {
          ok: false as const,
          error:
            error instanceof Error
              ? error.message
              : "Gagal menyimpan pengaturan ruang kerja.",
        };
      }
    },
    [runtimeMode, user, activeWorkspace, demoStore, showToast, handleUnauthorizedError]
  );

  // Scoped operational demo data for the currently active workspace
  const data: DemoWorkspaceData = useMemo(() => {
    if (runtimeMode === "production_auth") {
      return buildProductionWorkspaceProjection(activeWorkspace, user);
    }
    if (!user || !activeWorkspace) {
      return INITIAL_FALLBACK_DATA;
    }
    const record = demoStore.workspaces.find((w) => w.id === activeWorkspace.id);
    if (!record) return INITIAL_FALLBACK_DATA;
    return toLegacyDemoWorkspaceData(record, user);
  }, [runtimeMode, activeWorkspace, user, demoStore]);

  const mutateActiveDemoWorkspace = useCallback(
    (updater: (current: DemoWorkspaceData) => DemoWorkspaceData) => {
      if (runtimeMode !== "local_demo" || !user || !activeWorkspace) return;
      setDemoStore((prev) => {
        const next: DemoMultiWorkspaceStore = {
          ...prev,
          workspaces: prev.workspaces.map((ws) => {
            if (ws.id !== activeWorkspace.id) return ws;
            const projected = toLegacyDemoWorkspaceData(ws, user);
            const updated = updater(projected);
            return {
              ...ws,
              activities: updated.activities,
              members: updated.members,
            };
          }),
        };
        saveDemoMultiStore(window.localStorage, next);
        return next;
      });
    },
    [runtimeMode, user, activeWorkspace]
  );

  const createActivity = useCallback(
    (input: CreateActivityInput): DemoActivity => {
      const result = createActivityInWorkspace(data, input);
      mutateActiveDemoWorkspace(() => result.next);
      showToast(`Kegiatan "${input.title.trim()}" berhasil ditambahkan.`);
      return result.created;
    },
    [data, mutateActiveDemoWorkspace, showToast]
  );

  const updateActivity = useCallback(
    (activityId: string, input: UpdateActivityInput) => {
      mutateActiveDemoWorkspace((prev) =>
        updateActivityInWorkspace(prev, activityId, input)
      );
      showToast(`Perubahan pada "${input.title.trim()}" tersimpan.`);
    },
    [mutateActiveDemoWorkspace, showToast]
  );

  const updateActivityStatus = useCallback(
    (activityId: string, status: DemoActivityStatus) => {
      mutateActiveDemoWorkspace((prev) =>
        updateActivityStatusInWorkspace(prev, activityId, status)
      );
      const labelMap: Record<DemoActivityStatus, string> = {
        active: "Aktif",
        planned: "Direncanakan",
        completed: "Selesai",
        archived: "Diarsipkan (Hanya Baca)",
      };
      showToast(`Status kegiatan diperbarui menjadi ${labelMap[status]}.`);
    },
    [mutateActiveDemoWorkspace, showToast]
  );

  const deleteActivity = useCallback(
    (activityId: string) => {
      const target = data.activities.find((a) => a.id === activityId);
      mutateActiveDemoWorkspace((prev) =>
        deleteActivityInWorkspace(prev, activityId)
      );
      if (target && target.status !== "archived") {
        showToast(`Kegiatan "${target.title}" dihapus dari data demo.`);
      }
    },
    [data.activities, mutateActiveDemoWorkspace, showToast]
  );

  const updateTaskStatus = useCallback(
    (activityId: string, taskId: string, status: DemoTaskStatus) => {
      mutateActiveDemoWorkspace((prev) =>
        updateTaskStatusInWorkspace(prev, activityId, taskId, status)
      );
    },
    [mutateActiveDemoWorkspace]
  );

  const addTask = useCallback(
    (activityId: string, input: CreateTaskInput) => {
      mutateActiveDemoWorkspace((prev) =>
        addTaskInWorkspace(prev, activityId, input)
      );
      showToast(`Tugas "${input.title.trim()}" ditambahkan.`);
    },
    [mutateActiveDemoWorkspace, showToast]
  );

  const addDocumentLink = useCallback(
    (activityId: string, input: CreateDocumentLinkInput) => {
      mutateActiveDemoWorkspace((prev) =>
        addDocumentLinkInWorkspace(prev, activityId, input, referenceDate)
      );
      showToast(`Tautan dokumen "${input.title.trim()}" ditambahkan.`);
    },
    [mutateActiveDemoWorkspace, referenceDate, showToast]
  );

  const resetDemoData = useCallback(() => {
    if (runtimeMode !== "local_demo") return;
    const today = getLocalTodayIso();
    const fresh = createSeedDemoMultiStore(today);
    saveDemoMultiStore(window.localStorage, fresh);
    setReferenceDate(today);
    setDemoStore(fresh);
    if (user) {
      const stillExists = fresh.accounts.some((a) => a.userId === user.userId);
      if (!stillExists) {
        saveDemoSessionUser(window.localStorage, DEMO_QUICK_ACCOUNTS.admin.userId);
        setUser({
          userId: DEMO_QUICK_ACCOUNTS.admin.userId,
          name: DEMO_QUICK_ACCOUNTS.admin.name,
          email: DEMO_QUICK_ACCOUNTS.admin.email,
        });
      }
      const nextWs = listDemoWorkspacesForUser(
        fresh,
        stillExists ? user.userId : DEMO_QUICK_ACCOUNTS.admin.userId
      );
      const firstId = nextWs[0]?.id ?? null;
      setSelectedWorkspaceId(firstId);
      writeWorkspaceHint(firstId);
    }
    showToast("Data demo lokal dikembalikan ke kondisi awal.");
  }, [runtimeMode, user, showToast]);

  const dismissToast = useCallback(() => setToastMessage(null), []);

  const value = useMemo<AppSessionContextValue>(
    () => ({
      runtimeMode,
      sessionStatus,
      configError,
      sessionExpired,
      user,
      sessionExpiresAt,
      workspaces,
      activeWorkspace,
      selectWorkspace,
      createWorkspace,
      updateActiveWorkspaceSettings,
      refreshSession,
      signIn,
      signUp,
      signOut,
      signInDemoQuick,
      data,
      referenceDate,
      isHydrated,
      toastMessage,
      dismissToast,
      createActivity,
      updateActivity,
      updateActivityStatus,
      deleteActivity,
      updateTaskStatus,
      addTask,
      addDocumentLink,
      resetDemoData,
    }),
    [
      runtimeMode,
      sessionStatus,
      configError,
      sessionExpired,
      user,
      sessionExpiresAt,
      workspaces,
      activeWorkspace,
      selectWorkspace,
      createWorkspace,
      updateActiveWorkspaceSettings,
      refreshSession,
      signIn,
      signUp,
      signOut,
      signInDemoQuick,
      data,
      referenceDate,
      isHydrated,
      toastMessage,
      dismissToast,
      createActivity,
      updateActivity,
      updateActivityStatus,
      deleteActivity,
      updateTaskStatus,
      addTask,
      addDocumentLink,
      resetDemoData,
    ]
  );

  return (
    <AppSessionContext.Provider value={value}>
      {children}
      {toastMessage ? (
        <div className="toast" role="status" aria-live="polite">
          <span>{toastMessage}</span>
          <button
            type="button"
            className="btn btn-sm"
            style={{
              backgroundColor: "rgba(242,247,244,0.12)",
              color: "#f2f7f4",
              minHeight: 26,
              padding: "0 8px",
            }}
            onClick={dismissToast}
            aria-label="Tutup notifikasi"
          >
            Tutup
          </button>
        </div>
      ) : null}
    </AppSessionContext.Provider>
  );
}

export function useDemoWorkspace(): AppSessionContextValue {
  const ctx = useContext(AppSessionContext);
  if (!ctx) {
    throw new Error("useDemoWorkspace must be used inside DemoProvider");
  }
  return ctx;
}

export const useAppSession = useDemoWorkspace;
