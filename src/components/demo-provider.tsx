"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  apiArchiveWorkspaceActivity,
  apiCreateWorkspaceActivity,
  apiListWorkspaceActivities,
  apiUpdateWorkspaceActivity,
  createStaleRequestGuard,
  executeProductionActivityMutation,
  type ActivityMutationResult,
} from "@/lib/api/activities";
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
  addDivisionInWorkspace,
  addDocumentLinkInWorkspace,
  addTaskInWorkspace,
  createActivityInWorkspace,
  createSeedWorkspaceData,
  deleteActivityInWorkspace,
  deleteDivisionInWorkspace,
  deleteDocumentLinkInWorkspace,
  FALLBACK_REFERENCE_DATE,
  getLocalTodayIso,
  updateActivityInWorkspace,
  updateActivityStatusInWorkspace,
  updateDivisionInWorkspace,
  updateDocumentLinkInWorkspace,
  updateTaskInWorkspace,
  updateTaskStatusInWorkspace,
  type CreateActivityInput,
  type CreateDocumentLinkInput,
  type CreateTaskInput,
  type DemoActivity,
  type DemoActivityStatus,
  type DemoTask,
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
import type { ActivitySummaryDTO } from "@/types/activity";
import {
  isEditableActivityStatus,
  type AuthenticatedActor,
  type DomainRole,
} from "@/types/domain";
import type { WorkspaceSummaryDTO } from "@/types/workspace";

export const ACTIVE_WORKSPACE_HINT_KEY = "organisasiku:selected-workspace:v1";
export const ACTIVE_DEMO_WORKSPACE_HINT_KEY =
  "organisasiku:demo:selected-workspace:v1";

export type DemoRouteBase = "" | "/demo";

/**
 * Maps internal app paths into the active route namespace (`""` for real app,
 * `"/demo"` for the public no-login demo sandbox).
 */
export function resolveDemoRouteHref(
  routeBase: DemoRouteBase,
  path: string
): string {
  if (!routeBase || !path.startsWith("/")) {
    return path;
  }
  if (path === "/") {
    return routeBase;
  }
  if (path.startsWith("/?")) {
    return `${routeBase}${path.slice(1)}`;
  }
  if (
    path === routeBase ||
    path.startsWith(`${routeBase}/`) ||
    path.startsWith(`${routeBase}?`)
  ) {
    return path;
  }
  return `${routeBase}${path}`;
}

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
  isPublicDemo: boolean;
  routeBase: DemoRouteBase;
  resolveHref: (path: string) => string;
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
  prodActivities: ActivitySummaryDTO[];
  activitiesLoading: boolean;
  activitiesError: string | null;
  reloadActivities: () => Promise<void>;
  canCreateActivity: boolean;
  getProductionActivityMeta: (activityId: string) => ActivitySummaryDTO | null;
  referenceDate: string;
  isHydrated: boolean;
  toastMessage: string | null;
  dismissToast: () => void;
  createActivity: (
    input: CreateActivityInput
  ) => Promise<ActivityMutationResult<DemoActivity>>;
  updateActivity: (
    activityId: string,
    input: UpdateActivityInput
  ) => Promise<ActivityMutationResult<DemoActivity>>;
  updateActivityStatus: (
    activityId: string,
    status: DemoActivityStatus
  ) => Promise<AuthActionResult>;
  archiveActivity: (
    activityId: string
  ) => Promise<ActivityMutationResult<ActivitySummaryDTO | DemoActivity>>;
  deleteActivity: (activityId: string) => void;
  updateTaskStatus: (
    activityId: string,
    taskId: string,
    status: DemoTaskStatus
  ) => void;
  updateTask: (
    activityId: string,
    taskId: string,
    input: Partial<Pick<DemoTask, "title" | "divisionId" | "assigneeName" | "dueDate" | "status">>
  ) => void;
  addTask: (activityId: string, input: CreateTaskInput) => void;
  addDivision: (activityId: string, name: string) => void;
  updateDivision: (activityId: string, divisionId: string, name: string) => void;
  deleteDivision: (activityId: string, divisionId: string) => void;
  addDocumentLink: (activityId: string, input: CreateDocumentLinkInput) => void;
  updateDocumentLink: (
    activityId: string,
    documentId: string,
    input: Partial<CreateDocumentLinkInput>
  ) => void;
  deleteDocumentLink: (activityId: string, documentId: string) => void;
  resetDemoData: () => void;
  showNotice: (message: string) => void;
}

const AppSessionContext = createContext<AppSessionContextValue | null>(null);

const INITIAL_FALLBACK_DATA = createSeedWorkspaceData(FALLBACK_REFERENCE_DATE);

function readWorkspaceHint(storageKey: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function writeWorkspaceHint(
  storageKey: string,
  workspaceId: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    if (!workspaceId) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, workspaceId);
    }
  } catch {
    // Ignore storage error.
  }
}

export function toProjectedDemoActivity(dto: ActivitySummaryDTO): DemoActivity {
  return {
    id: dto.id,
    title: dto.title,
    period: dto.period ?? "",
    description: dto.description,
    location: dto.location ?? "",
    status: dto.status,
    startDate: dto.startDate,
    endDate: dto.endDate,
    chairName: dto.chairName,
    divisions: [],
    tasks: [],
    documents: [],
    externalMemberIds: [],
  };
}

function buildProductionWorkspaceProjection(
  ws: WorkspaceSummaryDTO | null,
  actor: AuthenticatedActor | null,
  activities: readonly ActivitySummaryDTO[]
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
    activities: activities.map(toProjectedDemoActivity),
  };
}

export function DemoProvider({
  initialBootstrap,
  routeBase = "",
  autoSignInDemo = false,
  children,
}: {
  initialBootstrap: InitialServerBootstrap;
  routeBase?: DemoRouteBase;
  autoSignInDemo?: boolean;
  children: ReactNode;
}) {
  const runtimeMode = initialBootstrap.runtimeMode;
  const isPublicDemo = routeBase === "/demo";
  const workspaceHintKey = isPublicDemo
    ? ACTIVE_DEMO_WORKSPACE_HINT_KEY
    : ACTIVE_WORKSPACE_HINT_KEY;

  const resolveHref = useCallback(
    (path: string) => resolveDemoRouteHref(routeBase, path),
    [routeBase]
  );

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

  // Production activities state strictly scoped to the active workspace
  const [prodActivities, setProdActivities] = useState<ActivitySummaryDTO[]>([]);
  const [prodActivitiesWorkspaceId, setProdActivitiesWorkspaceId] = useState<
    string | null
  >(null);
  const [activitiesLoading, setActivitiesLoading] = useState<boolean>(false);
  const [activitiesError, setActivitiesError] = useState<string | null>(null);
  const activityLoadGuardRef = useRef(createStaleRequestGuard());
  const activityAbortRef = useRef<AbortController | null>(null);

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
      const hint = readWorkspaceHint(workspaceHintKey);
      if (hint && initialBootstrap.workspaces.some((w) => w.id === hint)) {
        setSelectedWorkspaceId(hint);
      } else {
        const fallbackId = initialBootstrap.workspaces[0]?.id ?? null;
        setSelectedWorkspaceId(fallbackId);
        writeWorkspaceHint(workspaceHintKey, fallbackId);
      }
      setIsHydrated(true);
      return;
    }

    // Explicit local_demo hydration
    const loadedStore = loadDemoMultiStore(window.localStorage, today);
    saveDemoMultiStore(window.localStorage, loadedStore);
    let demoUser = loadDemoSessionUser(window.localStorage, loadedStore);

    if (!demoUser && autoSignInDemo) {
      const preset = DEMO_QUICK_ACCOUNTS.admin;
      const match = loadedStore.accounts.find((a) => a.userId === preset.userId);
      demoUser = match
        ? { userId: match.userId, name: match.name, email: match.email }
        : { userId: preset.userId, name: preset.name, email: preset.email };
      saveDemoSessionUser(window.localStorage, demoUser.userId);
    }

    setDemoStore(loadedStore);

    if (demoUser) {
      setUser(demoUser);
      setSessionStatus("authenticated");
      const accessible = listDemoWorkspacesForUser(loadedStore, demoUser.userId);
      const hint = readWorkspaceHint(workspaceHintKey);
      const validId =
        hint && accessible.some((w) => w.id === hint)
          ? hint
          : (accessible[0]?.id ?? null);
      setSelectedWorkspaceId(validId);
      writeWorkspaceHint(workspaceHintKey, validId);
    } else {
      setUser(null);
      setSessionStatus("unauthenticated");
      setSelectedWorkspaceId(null);
    }
    setIsHydrated(true);
  }, [
    runtimeMode,
    initialBootstrap.workspaces,
    autoSignInDemo,
    workspaceHintKey,
  ]);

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

  const resetProductionActivities = useCallback(() => {
    activityAbortRef.current?.abort();
    activityAbortRef.current = null;
    activityLoadGuardRef.current.invalidate();
    setProdActivities([]);
    setProdActivitiesWorkspaceId(null);
    setActivitiesLoading(false);
    setActivitiesError(null);
  }, []);

  const handleUnauthorizedError = useCallback(() => {
    resetProductionActivities();
    setUser(null);
    setProdWorkspaces([]);
    setSelectedWorkspaceId(null);
    writeWorkspaceHint(workspaceHintKey, null);
    setSessionExpiresAt(null);
    setSessionExpired(true);
    setSessionStatus("unauthenticated");
  }, [resetProductionActivities, workspaceHintKey]);

  const loadActivitiesForWorkspace = useCallback(
    async (workspaceId: string) => {
      if (runtimeMode !== "production_auth") return;

      activityAbortRef.current?.abort();
      const controller = new AbortController();
      activityAbortRef.current = controller;
      const seq = activityLoadGuardRef.current.begin(workspaceId);

      // Clear activities immediately when switching workspaces so stale records never leak across tenants
      setProdActivities((prev) =>
        prodActivitiesWorkspaceId === workspaceId ? prev : []
      );
      setActivitiesLoading(true);
      setActivitiesError(null);

      try {
        const fetched = await apiListWorkspaceActivities(
          workspaceId,
          {},
          { signal: controller.signal }
        );
        if (!activityLoadGuardRef.current.isCurrent(seq, workspaceId)) {
          return;
        }
        setProdActivities(fetched);
        setProdActivitiesWorkspaceId(workspaceId);
        setActivitiesLoading(false);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (!activityLoadGuardRef.current.isCurrent(seq, workspaceId)) {
          return;
        }
        if (error instanceof ClientApiError && error.status === 401) {
          handleUnauthorizedError();
          return;
        }
        setProdActivities([]);
        setProdActivitiesWorkspaceId(workspaceId);
        setActivitiesError(
          error instanceof ClientApiError
            ? error.message
            : "Gagal memuat daftar kegiatan ruang kerja."
        );
        setActivitiesLoading(false);
      }
    },
    [runtimeMode, prodActivitiesWorkspaceId, handleUnauthorizedError]
  );

  const reloadActivities = useCallback(async () => {
    if (runtimeMode !== "production_auth" || !activeWorkspace) return;
    await loadActivitiesForWorkspace(activeWorkspace.id);
  }, [runtimeMode, activeWorkspace, loadActivitiesForWorkspace]);

  // Synchronize production activities whenever active workspace or auth status changes
  useEffect(() => {
    if (runtimeMode !== "production_auth") return;
    if (sessionStatus !== "authenticated" || !activeWorkspace) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      resetProductionActivities();
      return;
    }
    void loadActivitiesForWorkspace(activeWorkspace.id);
    return () => {
      activityAbortRef.current?.abort();
    };
  }, [
    runtimeMode,
    sessionStatus,
    activeWorkspace,
    loadActivitiesForWorkspace,
    resetProductionActivities,
  ]);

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
        const hint = prev ?? readWorkspaceHint(workspaceHintKey);
        if (hint && result.workspaces.some((w) => w.id === hint)) {
          writeWorkspaceHint(workspaceHintKey, hint);
          return hint;
        }
        const firstId = result.workspaces[0]?.id ?? null;
        writeWorkspaceHint(workspaceHintKey, firstId);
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
  }, [runtimeMode, handleUnauthorizedError, workspaceHintKey]);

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
      if (runtimeMode === "production_auth" && target.id !== activeWorkspace?.id) {
        resetProductionActivities();
      }
      setSelectedWorkspaceId(target.id);
      writeWorkspaceHint(workspaceHintKey, target.id);
      showToast(`Beralih ke ruang kerja "${target.name}".`);
    },
    [
      workspaces,
      runtimeMode,
      activeWorkspace?.id,
      resetProductionActivities,
      showToast,
      workspaceHintKey,
    ]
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
        writeWorkspaceHint(workspaceHintKey, firstId);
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
    [runtimeMode, demoStore, refreshSession, showToast, workspaceHintKey]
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
        writeWorkspaceHint(workspaceHintKey, null);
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
    [runtimeMode, demoStore, refreshSession, showToast, workspaceHintKey]
  );

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    if (runtimeMode === "local_demo") {
      saveDemoSessionUser(window.localStorage, null);
      setUser(null);
      setSelectedWorkspaceId(null);
      writeWorkspaceHint(workspaceHintKey, null);
      setSessionExpired(false);
      setSessionStatus("unauthenticated");
      showToast("Anda telah keluar dari sesi demo.");
      return { ok: true };
    }

    return executeProductionSignOut({
      requestSignOut: authSignOut,
      clearClientSession: () => {
        resetProductionActivities();
        setUser(null);
        setProdWorkspaces([]);
        setSelectedWorkspaceId(null);
        writeWorkspaceHint(workspaceHintKey, null);
        setSessionExpiresAt(null);
        setSessionExpired(false);
        setSessionStatus("unauthenticated");
      },
      showToast,
    });
  }, [runtimeMode, resetProductionActivities, showToast, workspaceHintKey]);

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
      writeWorkspaceHint(workspaceHintKey, firstId);
      showToast(`Masuk ke Mode Demo sebagai ${actor.name}.`);
    },
    [runtimeMode, demoStore, showToast, workspaceHintKey]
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
        writeWorkspaceHint(workspaceHintKey, res.workspace.id);
        showToast(`Ruang kerja "${res.workspace.name}" berhasil dibuat.`);
        return { ok: true as const, workspace: res.workspace };
      }

      try {
        const created = await apiCreateWorkspace(payload);
        setProdWorkspaces((prev) => [...prev, created]);
        setSelectedWorkspaceId(created.id);
        writeWorkspaceHint(workspaceHintKey, created.id);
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
    [
      runtimeMode,
      user,
      demoStore,
      showToast,
      handleUnauthorizedError,
      workspaceHintKey,
    ]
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

  const scopedProdActivities = useMemo(() => {
    if (
      runtimeMode !== "production_auth" ||
      !activeWorkspace ||
      prodActivitiesWorkspaceId !== activeWorkspace.id
    ) {
      return [];
    }
    return prodActivities;
  }, [runtimeMode, activeWorkspace, prodActivitiesWorkspaceId, prodActivities]);

  const prodActivityById = useMemo(
    () => new Map(scopedProdActivities.map((item) => [item.id, item])),
    [scopedProdActivities]
  );

  const getProductionActivityMeta = useCallback(
    (activityId: string): ActivitySummaryDTO | null => {
      if (runtimeMode !== "production_auth") return null;
      return prodActivityById.get(activityId) ?? null;
    },
    [runtimeMode, prodActivityById]
  );

  const canCreateActivity = useMemo(() => {
    if (runtimeMode === "local_demo") {
      return activeWorkspace ? activeWorkspace.canManageSettings : true;
    }
    return Boolean(activeWorkspace?.canManageSettings);
  }, [runtimeMode, activeWorkspace]);

  // Scoped operational workspace data projection
  const data: DemoWorkspaceData = useMemo(() => {
    if (runtimeMode === "production_auth") {
      return buildProductionWorkspaceProjection(
        activeWorkspace,
        user,
        scopedProdActivities
      );
    }
    if (!user || !activeWorkspace) {
      return INITIAL_FALLBACK_DATA;
    }
    const record = demoStore.workspaces.find((w) => w.id === activeWorkspace.id);
    if (!record) return INITIAL_FALLBACK_DATA;
    return toLegacyDemoWorkspaceData(record, user);
  }, [runtimeMode, activeWorkspace, user, scopedProdActivities, demoStore]);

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
    async (
      input: CreateActivityInput
    ): Promise<ActivityMutationResult<DemoActivity>> => {
      if (runtimeMode === "local_demo") {
        const result = createActivityInWorkspace(data, input);
        mutateActiveDemoWorkspace(() => result.next);
        showToast(`Kegiatan "${input.title.trim()}" berhasil ditambahkan.`);
        return { ok: true, activity: result.created };
      }

      if (!activeWorkspace) {
        return { ok: false, error: "Ruang kerja aktif tidak ditemukan." };
      }
      if (!activeWorkspace.canManageSettings) {
        return {
          ok: false,
          error:
            "Anda tidak memiliki izin untuk membuat kegiatan pada ruang kerja ini.",
        };
      }

      const wsId = activeWorkspace.id;
      const result = await executeProductionActivityMutation({
        run: () =>
          apiCreateWorkspaceActivity(wsId, {
            title: input.title.trim(),
            chairName: input.chairName.trim(),
            startDate: input.startDate,
            endDate: input.endDate,
            status: input.status,
            description: input.description.trim(),
            period: input.period.trim() || null,
            location: input.location.trim() || null,
          }),
        onSuccess: async (created) => {
          setProdActivities((prev) => [
            created,
            ...prev.filter((item) => item.id !== created.id),
          ]);
          setProdActivitiesWorkspaceId(wsId);
          showToast(`Kegiatan "${created.title}" berhasil ditambahkan.`);
          await loadActivitiesForWorkspace(wsId);
        },
        onUnauthorized: handleUnauthorizedError,
        fallbackError: "Gagal membuat kegiatan baru.",
      });

      if (!result.ok) {
        return result;
      }
      return {
        ok: true,
        activity: toProjectedDemoActivity(result.activity),
      };
    },
    [
      runtimeMode,
      data,
      mutateActiveDemoWorkspace,
      activeWorkspace,
      loadActivitiesForWorkspace,
      handleUnauthorizedError,
      showToast,
    ]
  );

  const updateActivity = useCallback(
    async (
      activityId: string,
      input: UpdateActivityInput
    ): Promise<ActivityMutationResult<DemoActivity>> => {
      if (runtimeMode === "local_demo") {
        mutateActiveDemoWorkspace((prev) =>
          updateActivityInWorkspace(prev, activityId, input)
        );
        const existing = data.activities.find((a) => a.id === activityId);
        showToast(`Perubahan pada "${input.title.trim()}" tersimpan.`);
        return {
          ok: true,
          activity: existing
            ? {
                ...existing,
                title: input.title.trim(),
                period: input.period.trim() || existing.period,
                description: input.description.trim(),
                location: input.location.trim() || existing.location,
                status: input.status,
                startDate: input.startDate,
                endDate: input.endDate,
                chairName: input.chairName.trim(),
              }
            : {
                id: activityId,
                title: input.title.trim(),
                period: input.period.trim(),
                description: input.description.trim(),
                location: input.location.trim(),
                status: input.status,
                startDate: input.startDate,
                endDate: input.endDate,
                chairName: input.chairName.trim(),
                divisions: [],
                tasks: [],
                documents: [],
                externalMemberIds: [],
              },
        };
      }

      if (!activeWorkspace) {
        return { ok: false, error: "Ruang kerja aktif tidak ditemukan." };
      }
      if (!isEditableActivityStatus(input.status)) {
        return {
          ok: false,
          error:
            "Gunakan tindakan Arsipkan untuk mengarsipkan kegiatan secara permanen.",
        };
      }

      const wsId = activeWorkspace.id;
      const editableStatus = input.status;
      const result = await executeProductionActivityMutation({
        run: () =>
          apiUpdateWorkspaceActivity(wsId, activityId, {
            title: input.title.trim(),
            chairName: input.chairName.trim(),
            startDate: input.startDate,
            endDate: input.endDate,
            status: editableStatus,
            description: input.description.trim(),
            period: input.period.trim() || null,
            location: input.location.trim() || null,
          }),
        onSuccess: async (updated) => {
          setProdActivities((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
          showToast(`Perubahan pada "${updated.title}" tersimpan.`);
          await loadActivitiesForWorkspace(wsId);
        },
        onUnauthorized: handleUnauthorizedError,
        onForbiddenRefresh: () => loadActivitiesForWorkspace(wsId),
        fallbackError: "Gagal menyimpan perubahan kegiatan.",
      });

      if (!result.ok) {
        return result;
      }
      return {
        ok: true,
        activity: toProjectedDemoActivity(result.activity),
      };
    },
    [
      runtimeMode,
      data.activities,
      mutateActiveDemoWorkspace,
      activeWorkspace,
      loadActivitiesForWorkspace,
      handleUnauthorizedError,
      showToast,
    ]
  );

  const archiveActivity = useCallback(
    async (
      activityId: string
    ): Promise<ActivityMutationResult<ActivitySummaryDTO | DemoActivity>> => {
      if (runtimeMode === "local_demo") {
        mutateActiveDemoWorkspace((prev) =>
          updateActivityStatusInWorkspace(prev, activityId, "archived")
        );
        const existing = data.activities.find((a) => a.id === activityId);
        showToast("Kegiatan berhasil diarsipkan (hanya baca).");
        return {
          ok: true,
          activity: existing
            ? { ...existing, status: "archived" }
            : {
                id: activityId,
                title: "",
                period: "",
                description: "",
                location: "",
                status: "archived",
                startDate: "",
                endDate: "",
                chairName: "",
                divisions: [],
                tasks: [],
                documents: [],
                externalMemberIds: [],
              },
        };
      }

      if (!activeWorkspace) {
        return { ok: false, error: "Ruang kerja aktif tidak ditemukan." };
      }

      const wsId = activeWorkspace.id;
      return executeProductionActivityMutation({
        run: () => apiArchiveWorkspaceActivity(wsId, activityId),
        onSuccess: async (archived) => {
          setProdActivities((prev) =>
            prev.map((item) => (item.id === archived.id ? archived : item))
          );
          showToast(`Kegiatan "${archived.title}" diarsipkan (hanya baca).`);
          await loadActivitiesForWorkspace(wsId);
        },
        onUnauthorized: handleUnauthorizedError,
        onForbiddenRefresh: () => loadActivitiesForWorkspace(wsId),
        fallbackError: "Gagal mengarsipkan kegiatan.",
      });
    },
    [
      runtimeMode,
      data.activities,
      mutateActiveDemoWorkspace,
      activeWorkspace,
      loadActivitiesForWorkspace,
      handleUnauthorizedError,
      showToast,
    ]
  );

  const updateActivityStatus = useCallback(
    async (
      activityId: string,
      status: DemoActivityStatus
    ): Promise<AuthActionResult> => {
      if (runtimeMode === "local_demo") {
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
        return { ok: true };
      }

      if (!activeWorkspace) {
        return { ok: false, error: "Ruang kerja aktif tidak ditemukan." };
      }
      if (!isEditableActivityStatus(status)) {
        return {
          ok: false,
          error:
            "Pengarsipan kegiatan harus dilakukan melalui konfirmasi Arsipkan.",
        };
      }

      const current = prodActivityById.get(activityId);
      if (!current) {
        return { ok: false, error: "Kegiatan tidak ditemukan." };
      }
      if (current.isArchived || !current.canEdit) {
        return {
          ok: false,
          error: "Kegiatan bersifat hanya baca dan tidak dapat diubah.",
        };
      }

      const wsId = activeWorkspace.id;
      const result = await executeProductionActivityMutation({
        run: () =>
          apiUpdateWorkspaceActivity(wsId, activityId, {
            title: current.title,
            chairName: current.chairName,
            startDate: current.startDate,
            endDate: current.endDate,
            status,
            description: current.description,
            period: current.period,
            location: current.location,
          }),
        onSuccess: async (updated) => {
          setProdActivities((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
          const labelMap: Record<DemoActivityStatus, string> = {
            active: "Aktif",
            planned: "Direncanakan",
            completed: "Selesai",
            archived: "Diarsipkan (Hanya Baca)",
          };
          showToast(`Status kegiatan diperbarui menjadi ${labelMap[updated.status]}.`);
          await loadActivitiesForWorkspace(wsId);
        },
        onUnauthorized: handleUnauthorizedError,
        onForbiddenRefresh: () => loadActivitiesForWorkspace(wsId),
        fallbackError: "Gagal memperbarui status kegiatan.",
      });

      if (!result.ok) {
        showToast(result.error);
        return { ok: false, error: result.error };
      }
      return { ok: true };
    },
    [
      runtimeMode,
      mutateActiveDemoWorkspace,
      activeWorkspace,
      prodActivityById,
      loadActivitiesForWorkspace,
      handleUnauthorizedError,
      showToast,
    ]
  );

  const deleteActivity = useCallback(
    (activityId: string) => {
      // Production activities are strictly archive-only; hard delete is local_demo only.
      if (runtimeMode !== "local_demo") return;
      const target = data.activities.find((a) => a.id === activityId);
      mutateActiveDemoWorkspace((prev) =>
        deleteActivityInWorkspace(prev, activityId)
      );
      if (target && target.status !== "archived") {
        showToast(`Kegiatan "${target.title}" dihapus dari data demo.`);
      }
    },
    [runtimeMode, data.activities, mutateActiveDemoWorkspace, showToast]
  );

  const updateTaskStatus = useCallback(
    (activityId: string, taskId: string, status: DemoTaskStatus) => {
      if (runtimeMode !== "local_demo") return;
      mutateActiveDemoWorkspace((prev) =>
        updateTaskStatusInWorkspace(prev, activityId, taskId, status)
      );
    },
    [runtimeMode, mutateActiveDemoWorkspace]
  );

  const updateTask = useCallback(
    (
      activityId: string,
      taskId: string,
      input: Partial<Pick<DemoTask, "title" | "divisionId" | "assigneeName" | "dueDate" | "status">>
    ) => {
      if (runtimeMode !== "local_demo") return;
      mutateActiveDemoWorkspace((prev) =>
        updateTaskInWorkspace(prev, activityId, taskId, input)
      );
      showToast("Perubahan tugas berhasil disimpan.");
    },
    [runtimeMode, mutateActiveDemoWorkspace, showToast]
  );

  const addTask = useCallback(
    (activityId: string, input: CreateTaskInput) => {
      if (runtimeMode !== "local_demo") return;
      mutateActiveDemoWorkspace((prev) =>
        addTaskInWorkspace(prev, activityId, input)
      );
      showToast(`Tugas "${input.title.trim()}" ditambahkan.`);
    },
    [runtimeMode, mutateActiveDemoWorkspace, showToast]
  );

  const addDivision = useCallback(
    (activityId: string, name: string) => {
      if (runtimeMode !== "local_demo") return;
      mutateActiveDemoWorkspace((prev) =>
        addDivisionInWorkspace(prev, activityId, name)
      );
      showToast(`Divisi "${name.trim()}" ditambahkan.`);
    },
    [runtimeMode, mutateActiveDemoWorkspace, showToast]
  );

  const updateDivision = useCallback(
    (activityId: string, divisionId: string, name: string) => {
      if (runtimeMode !== "local_demo") return;
      mutateActiveDemoWorkspace((prev) =>
        updateDivisionInWorkspace(prev, activityId, divisionId, name)
      );
      showToast(`Divisi diperbarui menjadi "${name.trim()}".`);
    },
    [runtimeMode, mutateActiveDemoWorkspace, showToast]
  );

  const deleteDivision = useCallback(
    (activityId: string, divisionId: string) => {
      if (runtimeMode !== "local_demo") return;
      mutateActiveDemoWorkspace((prev) =>
        deleteDivisionInWorkspace(prev, activityId, divisionId)
      );
      showToast("Divisi berhasil dihapus.");
    },
    [runtimeMode, mutateActiveDemoWorkspace, showToast]
  );

  const addDocumentLink = useCallback(
    (activityId: string, input: CreateDocumentLinkInput) => {
      if (runtimeMode !== "local_demo") return;
      mutateActiveDemoWorkspace((prev) =>
        addDocumentLinkInWorkspace(prev, activityId, input, referenceDate)
      );
      showToast(`Tautan dokumen "${input.title.trim()}" ditambahkan.`);
    },
    [runtimeMode, mutateActiveDemoWorkspace, referenceDate, showToast]
  );

  const updateDocumentLink = useCallback(
    (
      activityId: string,
      documentId: string,
      input: Partial<CreateDocumentLinkInput>
    ) => {
      if (runtimeMode !== "local_demo") return;
      mutateActiveDemoWorkspace((prev) =>
        updateDocumentLinkInWorkspace(prev, activityId, documentId, input, referenceDate)
      );
      showToast("Tautan dokumen berhasil diperbarui.");
    },
    [runtimeMode, mutateActiveDemoWorkspace, referenceDate, showToast]
  );

  const deleteDocumentLink = useCallback(
    (activityId: string, documentId: string) => {
      if (runtimeMode !== "local_demo") return;
      mutateActiveDemoWorkspace((prev) =>
        deleteDocumentLinkInWorkspace(prev, activityId, documentId)
      );
      showToast("Tautan dokumen dihapus.");
    },
    [runtimeMode, mutateActiveDemoWorkspace, showToast]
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
      writeWorkspaceHint(workspaceHintKey, firstId);
    }
    showToast("Data demo lokal dikembalikan ke kondisi awal.");
  }, [runtimeMode, user, showToast, workspaceHintKey]);

  const dismissToast = useCallback(() => setToastMessage(null), []);

  const value = useMemo<AppSessionContextValue>(
    () => ({
      runtimeMode,
      isPublicDemo,
      routeBase,
      resolveHref,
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
      prodActivities: scopedProdActivities,
      activitiesLoading,
      activitiesError,
      reloadActivities,
      canCreateActivity,
      getProductionActivityMeta,
      referenceDate,
      isHydrated,
      toastMessage,
      dismissToast,
      createActivity,
      updateActivity,
      updateActivityStatus,
      archiveActivity,
      deleteActivity,
      updateTaskStatus,
      updateTask,
      addTask,
      addDivision,
      updateDivision,
      deleteDivision,
      addDocumentLink,
      updateDocumentLink,
      deleteDocumentLink,
      resetDemoData,
      showNotice: showToast,
    }),
    [
      runtimeMode,
      isPublicDemo,
      routeBase,
      resolveHref,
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
      scopedProdActivities,
      activitiesLoading,
      activitiesError,
      reloadActivities,
      canCreateActivity,
      getProductionActivityMeta,
      referenceDate,
      isHydrated,
      toastMessage,
      dismissToast,
      createActivity,
      updateActivity,
      updateActivityStatus,
      archiveActivity,
      deleteActivity,
      updateTaskStatus,
      updateTask,
      addTask,
      addDivision,
      updateDivision,
      deleteDivision,
      addDocumentLink,
      updateDocumentLink,
      deleteDocumentLink,
      resetDemoData,
      showToast,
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
