"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ActivityFormModal,
  ArchiveActivityDialog,
} from "@/components/activity-modal";
import { AppShell } from "@/components/app-shell";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  DOMAIN_ROLE_LABELS,
  toProjectedDemoActivity,
  useDemoWorkspace,
} from "@/components/demo-provider";
import {
  AlertIcon,
  ChevronRightIcon,
  EditIcon,
  ExternalLinkIcon,
  LockIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
} from "@/components/icons";
import {
  ActivityStatusBadge,
  DocumentCategoryBadge,
  EventHealthProgress,
} from "@/components/status-badges";
import {
  apiGetWorkspaceActivity,
  createStaleRequestGuard,
} from "@/lib/api/activities";
import {
  apiCreateActivityDocument,
  apiDeleteActivityDocument,
  apiListActivityDocuments,
  apiUpdateActivityDocument,
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_VISIBILITY_LABELS,
} from "@/lib/api/documents";
import {
  apiCreateActivityDivision,
  apiCreateActivityTask,
  apiDeleteActivityDivision,
  apiListActivityDivisions,
  apiListActivityTasks,
  apiUpdateActivityDivision,
  apiUpdateActivityTask,
  toEventHealthSummary,
} from "@/lib/api/tasks";
import { ClientApiError } from "@/lib/auth/client";
import {
  addDaysToIso,
  calculateActivityHealth,
  calculateEventHealth,
  diffIsoDays,
  formatDateRange,
  formatIndonesianDate,
  formatRelativeDueLabel,
  isTaskOverdue,
  isValidExternalHttpUrl,
  type DemoActivityStatus,
  type DemoDocumentCategory,
  type DemoDocumentLink,
  type DemoTaskStatus,
} from "@/lib/demo";
import type { ActivitySummaryDTO } from "@/types/activity";
import type { ActivityDocumentDTO } from "@/types/document";
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_VISIBILITIES,
  type DocumentCategory,
  type DocumentVisibility,
} from "@/types/domain";
import type { ActivityDivisionDTO, ActivityTaskDTO } from "@/types/task";
import { buildSupportiveEventHealthGuidance } from "@/types/workload";

type DetailSectionTab = "tasks" | "documents" | "committee";
type TaskUrgencyFilter = "all" | "overdue" | "open" | "done";

function isSimulatedDemoDocUrl(rawUrl: string): boolean {
  return rawUrl.includes("drive.google.com/file/d/demo-");
}

function extractDomainHost(rawUrl: string): string | null {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, "");
    return host || null;
  } catch {
    return null;
  }
}

function deriveDefaultDueDate(
  startDate: string,
  endDate: string,
  referenceDate: string
): string {
  const candidate = addDaysToIso(referenceDate, 5);
  if (candidate >= startDate && candidate <= endDate) return candidate;
  if (endDate >= referenceDate) return endDate;
  return startDate || referenceDate;
}

function KegiatanDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const activityId = typeof params.id === "string" ? params.id : "";
  const initialUrgency: TaskUrgencyFilter =
    searchParams.get("urgency") === "overdue" ? "overdue" : "all";
  const initialTab: DetailSectionTab =
    searchParams.get("tab") === "documents"
      ? "documents"
      : searchParams.get("tab") === "committee"
        ? "committee"
        : "tasks";

  const {
    runtimeMode,
    resolveHref,
    sessionStatus,
    activeWorkspace,
    canCreateActivity,
    data,
    getProductionActivityMeta,
    reloadActivities,
    referenceDate,
    createActivity,
    updateActivity,
    updateActivityStatus,
    archiveActivity,
    updateTaskStatus,
    updateTask,
    addTask,
    addDivision,
    updateDivision,
    deleteDivision,
    addDocumentLink,
    updateDocumentLink,
    deleteDocumentLink,
    showNotice,
  } = useDemoWorkspace();

  const isProduction = runtimeMode === "production_auth";

  const [prodDetail, setProdDetail] = useState<ActivitySummaryDTO | null>(null);
  const [prodDivisions, setProdDivisions] = useState<ActivityDivisionDTO[]>([]);
  const [prodTasks, setProdTasks] = useState<ActivityTaskDTO[]>([]);
  const [prodDocuments, setProdDocuments] = useState<ActivityDocumentDTO[]>([]);
  const [prodDetailScopeKey, setProdDetailScopeKey] = useState<string | null>(
    null
  );
  const [detailLoading, setDetailLoading] = useState<boolean>(isProduction);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailNotFound, setDetailNotFound] = useState<boolean>(false);
  const detailGuardRef = useRef(createStaleRequestGuard());
  const detailAbortRef = useRef<AbortController | null>(null);
  const newTaskTitleRef = useRef<HTMLInputElement | null>(null);
  const tasksPanelRef = useRef<HTMLElement | null>(null);

  const scopeKey = activeWorkspace ? `${activeWorkspace.id}:${activityId}` : null;

  const loadProductionDetail = useCallback(async () => {
    if (
      !isProduction ||
      sessionStatus !== "authenticated" ||
      !activeWorkspace ||
      !activityId
    ) {
      return;
    }
    const key = `${activeWorkspace.id}:${activityId}`;
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    const seq = detailGuardRef.current.begin(key);

    setDetailLoading(true);
    setDetailError(null);
    setDetailNotFound(false);

    try {
      const [fetched, fetchedDivisions, fetchedTasks, fetchedDocuments] =
        await Promise.all([
          apiGetWorkspaceActivity(activeWorkspace.id, activityId, {
            signal: controller.signal,
          }),
          apiListActivityDivisions(activeWorkspace.id, activityId, {
            signal: controller.signal,
          }),
          apiListActivityTasks(activeWorkspace.id, activityId, {
            signal: controller.signal,
          }),
          apiListActivityDocuments(activeWorkspace.id, activityId, {
            signal: controller.signal,
          }),
        ]);
      if (!detailGuardRef.current.isCurrent(seq, key)) return;
      setProdDetail(fetched);
      setProdDivisions(fetchedDivisions);
      setProdTasks(fetchedTasks);
      setProdDocuments(fetchedDocuments);
      setProdDetailScopeKey(key);
      setDetailLoading(false);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (!detailGuardRef.current.isCurrent(seq, key)) return;
      if (error instanceof ClientApiError && error.status === 404) {
        setProdDetail(null);
        setProdDivisions([]);
        setProdTasks([]);
        setProdDocuments([]);
        setProdDetailScopeKey(key);
        setDetailNotFound(true);
        setDetailLoading(false);
        return;
      }
      setProdDetail(null);
      setProdDivisions([]);
      setProdTasks([]);
      setProdDocuments([]);
      setProdDetailScopeKey(key);
      setDetailError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal memuat detail kegiatan."
      );
      setDetailLoading(false);
    }
  }, [isProduction, sessionStatus, activeWorkspace, activityId]);

  useEffect(() => {
    if (!isProduction) return;
    if (sessionStatus !== "authenticated" || !activeWorkspace || !activityId) {
      detailAbortRef.current?.abort();
      detailGuardRef.current.invalidate();
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setProdDetail(null);
      setProdDivisions([]);
      setProdTasks([]);
      setProdDocuments([]);
      setProdDetailScopeKey(null);
      setDetailLoading(false);
      return;
    }
    void loadProductionDetail();
    return () => {
      detailAbortRef.current?.abort();
    };
  }, [isProduction, sessionStatus, activeWorkspace, activityId, loadProductionDetail]);

  const syncedProdMeta = useMemo(() => {
    if (!isProduction) return null;
    if (prodDetail && prodDetailScopeKey === scopeKey) {
      return prodDetail;
    }
    return getProductionActivityMeta(activityId);
  }, [
    isProduction,
    prodDetail,
    prodDetailScopeKey,
    scopeKey,
    getProductionActivityMeta,
    activityId,
  ]);

  const scopedProdDivisions = useMemo(
    () => (isProduction && prodDetailScopeKey === scopeKey ? prodDivisions : []),
    [isProduction, prodDetailScopeKey, scopeKey, prodDivisions]
  );

  const scopedProdTasks = useMemo(
    () => (isProduction && prodDetailScopeKey === scopeKey ? prodTasks : []),
    [isProduction, prodDetailScopeKey, scopeKey, prodTasks]
  );

  const scopedProdDocuments = useMemo(
    () => (isProduction && prodDetailScopeKey === scopeKey ? prodDocuments : []),
    [isProduction, prodDetailScopeKey, scopeKey, prodDocuments]
  );

  const activity = useMemo(() => {
    if (isProduction) {
      if (!syncedProdMeta) return null;
      const base = toProjectedDemoActivity(syncedProdMeta);
      return {
        ...base,
        divisions: scopedProdDivisions.map((div) => ({
          id: div.id,
          name: div.name,
          coordinatorMemberId: null,
          memberIds: [],
        })),
        tasks: scopedProdTasks.map((task) => ({
          id: task.id,
          divisionId: task.divisionId,
          title: task.title,
          assigneeName: task.assigneeName,
          dueDate: task.dueDate,
          status: task.status,
        })),
        documents: scopedProdDocuments.map((doc) => ({
          id: doc.id,
          title: doc.title,
          category: DOCUMENT_CATEGORY_LABELS[doc.category] as DemoDocumentCategory,
          url: doc.externalUrl,
          visibility:
            doc.visibility === "internal_only"
              ? ("Internal Organisasi" as const)
              : doc.visibility === "admin_only"
                ? ("Pengurus & Koordinator" as const)
                : ("Seluruh Panitia" as const),
          updatedAt: doc.updatedAt.slice(0, 10),
        })),
      };
    }
    return data.activities.find((item) => item.id === activityId) ?? null;
  }, [
    isProduction,
    syncedProdMeta,
    scopedProdDivisions,
    scopedProdTasks,
    scopedProdDocuments,
    data.activities,
    activityId,
  ]);

  const [activeTab, setActiveTab] = useState<DetailSectionTab>(initialTab);
  const [selectedDivisionId, setSelectedDivisionId] = useState<string>("all");
  const [urgencyFilter, setUrgencyFilter] =
    useState<TaskUrgencyFilter>(initialUrgency);
  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Single active inline form/editor state (one thing at a time)
  const [showAddDivision, setShowAddDivision] = useState(false);
  const [showAddTask, setShowAddTask] = useState(false);
  const [showAddDoc, setShowAddDoc] = useState(false);

  // Add division fields
  const [divisionName, setDivisionName] = useState("");
  const [divisionCoordinator, setDivisionCoordinator] = useState("");
  const [divisionSubmitting, setDivisionSubmitting] = useState(false);
  const [divisionError, setDivisionError] = useState<string | null>(null);

  // Inline edit division state
  const [editingDivisionId, setEditingDivisionId] = useState<string | null>(null);
  const [editDivName, setEditDivName] = useState("");
  const [editDivCoordinator, setEditDivCoordinator] = useState("");
  const [editDivSubmitting, setEditDivSubmitting] = useState(false);

  // Add task fields
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDivisionId, setTaskDivisionId] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskSubmitting, setTaskSubmitting] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [taskActionError, setTaskActionError] = useState<string | null>(null);

  // Inline edit task state
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState("");
  const [editTaskDivisionId, setEditTaskDivisionId] = useState("");
  const [editTaskAssignee, setEditTaskAssignee] = useState("");
  const [editTaskDueDate, setEditTaskDueDate] = useState("");
  const [editTaskSubmitting, setEditTaskSubmitting] = useState(false);

  // Add document fields
  const [docTitle, setDocTitle] = useState("");
  const [docCategory, setDocCategory] = useState<DemoDocumentCategory>("Proposal");
  const [prodDocCategory, setProdDocCategory] =
    useState<DocumentCategory>("proposal");
  const [prodDocVisibility, setProdDocVisibility] =
    useState<DocumentVisibility>("all_committee");
  const [docUrl, setDocUrl] = useState("");
  const [docNotes, setDocNotes] = useState("");
  const [docVisibility, setDocVisibility] =
    useState<DemoDocumentLink["visibility"]>("Seluruh Panitia");
  const [docSubmitting, setDocSubmitting] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  // Inline edit document state
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [editDocTitle, setEditDocTitle] = useState("");
  const [editDocCategory, setEditDocCategory] =
    useState<DemoDocumentCategory>("Proposal");
  const [editProdDocCategory, setEditProdDocCategory] =
    useState<DocumentCategory>("proposal");
  const [editDocVisibility, setEditDocVisibility] =
    useState<DemoDocumentLink["visibility"]>("Seluruh Panitia");
  const [editProdDocVisibility, setEditProdDocVisibility] =
    useState<DocumentVisibility>("all_committee");
  const [editDocUrl, setEditDocUrl] = useState("");
  const [editDocNotes, setEditDocNotes] = useState("");
  const [editDocSubmitting, setEditDocSubmitting] = useState(false);

  // Shared confirmation dialog for destructive deletes
  const [confirmState, setConfirmState] = useState<{
    kind: "division" | "document";
    id: string;
    title: string;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const memberMap = useMemo(
    () => new Map(data.members.map((member) => [member.id, member])),
    [data.members]
  );

  const suggestedMemberNames = useMemo(() => {
    const names = new Set<string>();
    if (activity?.chairName) names.add(activity.chairName);
    for (const m of data.members) names.add(m.name);
    for (const t of activity?.tasks ?? []) {
      if (t.assigneeName) names.add(t.assigneeName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, "id-ID"));
  }, [activity, data.members]);

  const closeAllInlineEditors = () => {
    setShowAddDivision(false);
    setShowAddTask(false);
    setShowAddDoc(false);
    setEditingDivisionId(null);
    setEditingTaskId(null);
    setEditingDocId(null);
  };

  if (isProduction && detailLoading && !activity) {
    return (
      <AppShell title="Memuat Kegiatan...">
        <div className="panel">
          <div className="skeleton-list" role="status" aria-live="polite" aria-label="Memuat detail kegiatan">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="skeleton-row">
                <div className="skeleton-line lg w-60" />
                <div className="skeleton-line w-80" />
                <div className="skeleton-line w-40" />
              </div>
            ))}
          </div>
        </div>
      </AppShell>
    );
  }

  if (isProduction && detailError && !activity) {
    return (
      <AppShell title="Detail Kegiatan">
        <div className="panel">
          <div className="empty-state" role="alert">
            <AlertIcon size={22} style={{ color: "var(--status-danger-text)" }} />
            <h2 className="empty-title">Gagal memuat detail kegiatan</h2>
            <p className="empty-desc">{detailError}</p>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void loadProductionDetail()}
              >
                <RefreshIcon size={14} />
                <span>Muat Ulang</span>
              </button>
              <Link href={resolveHref("/kegiatan")} className="btn btn-primary btn-sm">
                Kembali ke Daftar Kegiatan
              </Link>
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  if (!activity || (isProduction && detailNotFound)) {
    return (
      <AppShell title="Kegiatan Tidak Ditemukan">
        <div className="panel">
          <div className="empty-state">
            <h2 className="empty-title">Data kegiatan tidak ditemukan</h2>
            <p className="empty-desc">
              {isProduction
                ? "Kegiatan tidak ditemukan pada ruang kerja aktif Anda atau alamat tautan tidak valid."
                : "Kegiatan mungkin telah dihapus dari data demo lokal atau alamat tautan tidak valid."}
            </p>
            <Link
              href={resolveHref("/kegiatan")}
              className="btn btn-primary btn-sm"
              style={{ marginTop: 8 }}
            >
              Kembali ke Daftar Kegiatan
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const isArchived = isProduction
    ? (syncedProdMeta?.isArchived ?? activity.status === "archived")
    : activity.status === "archived";
  const canEdit = isProduction
    ? Boolean(syncedProdMeta?.canEdit) && !isArchived
    : canCreateActivity && !isArchived;
  const canArchive = isProduction
    ? Boolean(syncedProdMeta?.canArchive) && !isArchived
    : canCreateActivity && !isArchived;
  const archivedAtDate = syncedProdMeta?.archivedAt
    ? syncedProdMeta.archivedAt.slice(0, 10)
    : null;
  const health =
    isProduction && prodDetailScopeKey !== scopeKey && syncedProdMeta?.health
      ? toEventHealthSummary(syncedProdMeta.health, isArchived)
      : calculateActivityHealth(activity, referenceDate);
  const divisionMap = new Map(activity.divisions.map((div) => [div.id, div.name]));
  const prodDivisionById = new Map(
    scopedProdDivisions.map((div) => [div.id, div])
  );
  const prodDocumentById = new Map(
    scopedProdDocuments.map((doc) => [doc.id, doc])
  );

  const incompleteTasksCount = Math.max(
    0,
    health.nonCancelledCount - health.completedCount
  );

  const overdueTasksCount = activity.tasks.filter(
    (t) => !isArchived && isTaskOverdue(t, referenceDate)
  ).length;
  const openTasksCount = activity.tasks.filter(
    (t) => t.status === "todo" || t.status === "in_progress"
  ).length;
  const doneTasksCount = activity.tasks.filter((t) => t.status === "done").length;

  const concentratedAssignee = (() => {
    const activeTasks = activity.tasks.filter(
      (t) => t.status === "todo" || t.status === "in_progress"
    );
    if (activeTasks.length < 4) return null;
    const counts = new Map<string, { name: string; count: number }>();
    for (const task of activeTasks) {
      const key = task.assigneeName.trim().toLowerCase();
      if (!key) continue;
      const existing = counts.get(key) ?? {
        name: task.assigneeName.trim(),
        count: 0,
      };
      existing.count += 1;
      counts.set(key, existing);
    }
    let top: { name: string; count: number } | null = null;
    for (const entry of counts.values()) {
      if (!top || entry.count > top.count) top = entry;
    }
    if (top && top.count / activeTasks.length >= 0.6) {
      return {
        name: top.name,
        activeCount: top.count,
        totalActive: activeTasks.length,
      };
    }
    return null;
  })();

  const supportiveGuidance = buildSupportiveEventHealthGuidance({
    isArchived,
    nonCancelledCount: health.nonCancelledCount,
    completedCount: health.completedCount,
    overdueCount: health.overdueIncompleteCount,
    completionPercentage: health.completionPercentage,
    concentratedAssignee,
  });

  const filteredTasks = activity.tasks.filter((task) => {
    if (selectedDivisionId !== "all" && task.divisionId !== selectedDivisionId) {
      return false;
    }
    if (urgencyFilter === "overdue") {
      return !isArchived && isTaskOverdue(task, referenceDate);
    }
    if (urgencyFilter === "open") {
      return task.status === "todo" || task.status === "in_progress";
    }
    if (urgencyFilter === "done") {
      return task.status === "done";
    }
    return true;
  });

  const assignedMemberIds = new Set<string>();
  for (const div of activity.divisions) {
    if (div.coordinatorMemberId) assignedMemberIds.add(div.coordinatorMemberId);
    for (const memberId of div.memberIds) assignedMemberIds.add(memberId);
  }
  for (const extId of activity.externalMemberIds) assignedMemberIds.add(extId);

  const committeeMembers = Array.from(assignedMemberIds)
    .map((id) => memberMap.get(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  const effectiveDivisionId =
    taskDivisionId && activity.divisions.some((d) => d.id === taskDivisionId)
      ? taskDivisionId
      : (activity.divisions[0]?.id ?? "");

  const effectiveTaskDueDate =
    taskDueDate ||
    deriveDefaultDueDate(activity.startDate, activity.endDate, referenceDate);

  const activeRoleLabel = activeWorkspace
    ? DOMAIN_ROLE_LABELS[activeWorkspace.role]
    : "Anggota";

  // --- Division handlers ---
  const handleAddDivision = async (event: FormEvent) => {
    event.preventDefault();
    if (isArchived || !canEdit || divisionSubmitting) return;
    const trimmedName = divisionName.trim();
    if (trimmedName.length < 2) {
      setDivisionError("Nama divisi minimal 2 karakter.");
      return;
    }

    if (!isProduction) {
      addDivision(activity.id, trimmedName);
      setDivisionName("");
      setDivisionCoordinator("");
      setDivisionError(null);
      setShowAddDivision(false);
      return;
    }

    if (!activeWorkspace) return;
    setDivisionSubmitting(true);
    setDivisionError(null);
    try {
      const created = await apiCreateActivityDivision(
        activeWorkspace.id,
        activity.id,
        {
          name: trimmedName,
          description: "",
          coordinatorName: divisionCoordinator.trim() || null,
        }
      );
      setDivisionName("");
      setDivisionCoordinator("");
      setShowAddDivision(false);
      setTaskDivisionId(created.id);
      showNotice(`Divisi "${created.name}" berhasil ditambahkan.`);
      await Promise.all([loadProductionDetail(), reloadActivities()]);
    } catch (error) {
      setDivisionError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal menambahkan divisi baru."
      );
    } finally {
      setDivisionSubmitting(false);
    }
  };

  const handleSaveDivisionEdit = async (event: FormEvent, divisionId: string) => {
    event.preventDefault();
    if (isArchived || !canEdit || editDivSubmitting) return;
    const trimmedName = editDivName.trim();
    if (trimmedName.length < 2) {
      setDivisionError("Nama divisi minimal 2 karakter.");
      return;
    }

    if (!isProduction) {
      updateDivision(activity.id, divisionId, trimmedName);
      setEditingDivisionId(null);
      setDivisionError(null);
      return;
    }

    if (!activeWorkspace) return;
    setEditDivSubmitting(true);
    setDivisionError(null);
    try {
      await apiUpdateActivityDivision(
        activeWorkspace.id,
        activity.id,
        divisionId,
        {
          name: trimmedName,
          coordinatorName: editDivCoordinator.trim() || null,
        }
      );
      setEditingDivisionId(null);
      showNotice("Perubahan divisi berhasil disimpan.");
      await Promise.all([loadProductionDetail(), reloadActivities()]);
    } catch (error) {
      setDivisionError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal memperbarui divisi."
      );
    } finally {
      setEditDivSubmitting(false);
    }
  };

  // --- Task handlers ---
  const submitNewTask = async (keepOpen: boolean) => {
    if (isArchived || !canEdit || taskSubmitting) return;
    if (taskTitle.trim().length < 3) {
      setTaskError("Judul tugas minimal 3 karakter.");
      return;
    }
    if (!effectiveDivisionId) {
      setTaskError("Tambahkan dan pilih divisi terlebih dahulu.");
      return;
    }
    if (taskAssignee.trim().length < 2) {
      setTaskError("Penanggung jawab (PIC) wajib diisi.");
      return;
    }
    if (!effectiveTaskDueDate) {
      setTaskError("Tenggat tugas wajib diisi.");
      return;
    }

    if (!isProduction) {
      addTask(activity.id, {
        divisionId: effectiveDivisionId,
        title: taskTitle,
        assigneeName: taskAssignee,
        dueDate: effectiveTaskDueDate,
        status: "todo",
      });
      setTaskTitle("");
      setTaskError(null);
      if (keepOpen) {
        window.requestAnimationFrame(() => newTaskTitleRef.current?.focus());
      } else {
        setTaskAssignee("");
        setShowAddTask(false);
      }
      return;
    }

    if (!activeWorkspace) return;
    setTaskSubmitting(true);
    setTaskError(null);
    setTaskActionError(null);
    try {
      await apiCreateActivityTask(activeWorkspace.id, activity.id, {
        divisionId: effectiveDivisionId,
        title: taskTitle.trim(),
        description: "",
        assigneeName: taskAssignee.trim(),
        assigneeUserId: null,
        dueDate: effectiveTaskDueDate,
        status: "todo",
      });
      setTaskTitle("");
      showNotice("Tugas baru berhasil ditambahkan.");
      if (keepOpen) {
        window.requestAnimationFrame(() => newTaskTitleRef.current?.focus());
      } else {
        setTaskAssignee("");
        setShowAddTask(false);
      }
      await Promise.all([loadProductionDetail(), reloadActivities()]);
    } catch (error) {
      setTaskError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal menambahkan tugas baru."
      );
    } finally {
      setTaskSubmitting(false);
    }
  };

  const handleSaveTaskEdit = async (event: FormEvent, taskId: string) => {
    event.preventDefault();
    if (isArchived || !canEdit || editTaskSubmitting) return;
    if (editTaskTitle.trim().length < 3) {
      setTaskActionError("Judul tugas minimal 3 karakter.");
      return;
    }
    if (editTaskAssignee.trim().length < 2) {
      setTaskActionError("Penanggung jawab (PIC) wajib diisi.");
      return;
    }
    if (!editTaskDueDate) {
      setTaskActionError("Tenggat tugas wajib diisi.");
      return;
    }

    if (!isProduction) {
      updateTask(activity.id, taskId, {
        title: editTaskTitle,
        divisionId: editTaskDivisionId,
        assigneeName: editTaskAssignee,
        dueDate: editTaskDueDate,
      });
      setEditingTaskId(null);
      setTaskActionError(null);
      return;
    }

    if (!activeWorkspace) return;
    setEditTaskSubmitting(true);
    setTaskActionError(null);
    try {
      await apiUpdateActivityTask(activeWorkspace.id, activity.id, taskId, {
        title: editTaskTitle.trim(),
        divisionId: editTaskDivisionId,
        assigneeName: editTaskAssignee.trim(),
        dueDate: editTaskDueDate,
      });
      setEditingTaskId(null);
      showNotice("Perubahan tugas berhasil disimpan.");
      await Promise.all([loadProductionDetail(), reloadActivities()]);
    } catch (error) {
      setTaskActionError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal memperbarui rincian tugas."
      );
    } finally {
      setEditTaskSubmitting(false);
    }
  };

  const handleTaskStatusChange = async (
    taskId: string,
    nextStatus: DemoTaskStatus
  ) => {
    if (isArchived || !canEdit) return;
    if (!isProduction) {
      updateTaskStatus(activity.id, taskId, nextStatus);
      return;
    }
    if (!activeWorkspace || busyTaskId) return;

    setBusyTaskId(taskId);
    setTaskActionError(null);
    try {
      await apiUpdateActivityTask(activeWorkspace.id, activity.id, taskId, {
        status: nextStatus,
      });
      await Promise.all([loadProductionDetail(), reloadActivities()]);
    } catch (error) {
      setTaskActionError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal memperbarui status tugas."
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  // --- Document handlers ---
  const handleAddDocument = async (event: FormEvent) => {
    event.preventDefault();
    if (isArchived || !canEdit || docSubmitting) return;
    if (docTitle.trim().length < 3) {
      setDocError("Judul dokumen minimal 3 karakter.");
      return;
    }
    if (!isValidExternalHttpUrl(docUrl)) {
      setDocError(
        "Masukkan tautan eksternal yang valid (diawali https:// atau http://)."
      );
      return;
    }

    if (!isProduction) {
      addDocumentLink(activity.id, {
        title: docTitle,
        category: docCategory,
        url: docUrl,
        visibility: docVisibility,
      });
      setDocTitle("");
      setDocUrl("");
      setDocError(null);
      setShowAddDoc(false);
      return;
    }

    if (!activeWorkspace) return;
    setDocSubmitting(true);
    setDocError(null);
    try {
      await apiCreateActivityDocument(activeWorkspace.id, activity.id, {
        title: docTitle.trim(),
        category: prodDocCategory,
        externalUrl: docUrl.trim(),
        visibility: prodDocVisibility,
        notes: docNotes.trim(),
      });
      setDocTitle("");
      setDocUrl("");
      setDocNotes("");
      setShowAddDoc(false);
      showNotice("Tautan dokumen berhasil ditambahkan.");
      await Promise.all([loadProductionDetail(), reloadActivities()]);
    } catch (error) {
      setDocError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal menambahkan tautan dokumen."
      );
    } finally {
      setDocSubmitting(false);
    }
  };

  const handleSaveDocEdit = async (event: FormEvent, docId: string) => {
    event.preventDefault();
    if (isArchived || !canEdit || editDocSubmitting) return;
    if (editDocTitle.trim().length < 3) {
      setDocError("Judul dokumen minimal 3 karakter.");
      return;
    }
    if (!isValidExternalHttpUrl(editDocUrl)) {
      setDocError("Masukkan tautan eksternal yang valid (https:// atau http://).");
      return;
    }

    if (!isProduction) {
      updateDocumentLink(activity.id, docId, {
        title: editDocTitle,
        category: editDocCategory,
        url: editDocUrl,
        visibility: editDocVisibility,
      });
      setEditingDocId(null);
      setDocError(null);
      return;
    }

    if (!activeWorkspace) return;
    setEditDocSubmitting(true);
    setDocError(null);
    try {
      await apiUpdateActivityDocument(activeWorkspace.id, activity.id, docId, {
        title: editDocTitle.trim(),
        category: editProdDocCategory,
        externalUrl: editDocUrl.trim(),
        visibility: editProdDocVisibility,
        notes: editDocNotes.trim(),
      });
      setEditingDocId(null);
      showNotice("Tautan dokumen berhasil diperbarui.");
      await Promise.all([loadProductionDetail(), reloadActivities()]);
    } catch (error) {
      setDocError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal memperbarui tautan dokumen."
      );
    } finally {
      setEditDocSubmitting(false);
    }
  };

  // --- Shared confirmed delete handler ---
  const handleConfirmDelete = async () => {
    if (!confirmState || confirmLoading) return;

    if (!isProduction) {
      if (confirmState.kind === "division") {
        deleteDivision(activity.id, confirmState.id);
        if (selectedDivisionId === confirmState.id) {
          setSelectedDivisionId("all");
        }
      } else {
        deleteDocumentLink(activity.id, confirmState.id);
      }
      setConfirmState(null);
      setConfirmError(null);
      return;
    }

    if (!activeWorkspace) return;
    setConfirmLoading(true);
    setConfirmError(null);
    try {
      if (confirmState.kind === "division") {
        await apiDeleteActivityDivision(
          activeWorkspace.id,
          activity.id,
          confirmState.id
        );
        if (selectedDivisionId === confirmState.id) {
          setSelectedDivisionId("all");
        }
        showNotice(`Divisi "${confirmState.title}" berhasil dihapus.`);
      } else {
        await apiDeleteActivityDocument(
          activeWorkspace.id,
          activity.id,
          confirmState.id
        );
        showNotice(`Tautan "${confirmState.title}" berhasil dihapus.`);
      }
      setConfirmState(null);
      await Promise.all([loadProductionDetail(), reloadActivities()]);
    } catch (error) {
      setConfirmError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal menghapus item. Silakan coba kembali."
      );
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleStatusChange = async (nextStatus: DemoActivityStatus) => {
    if (isArchived || !canEdit || statusUpdating) return;
    if (nextStatus === "archived") {
      setArchiveOpen(true);
      return;
    }
    setStatusUpdating(true);
    setStatusError(null);
    try {
      const result = await updateActivityStatus(activity.id, nextStatus);
      if (!result.ok) {
        setStatusError(result.error);
        return;
      }
      if (isProduction) {
        await loadProductionDetail();
      }
    } catch (error) {
      setStatusError(
        error instanceof Error
          ? error.message
          : "Gagal memperbarui status kegiatan."
      );
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleSelectDivision = (divId: string) => {
    setSelectedDivisionId((prev) => (prev === divId ? "all" : divId));
    if (typeof window !== "undefined" && window.innerWidth <= 1080) {
      tasksPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <AppShell
      title={activity.title}
      subtitle={`${activity.period ? `Periode ${activity.period} · ` : ""}Ketua Panitia: ${activity.chairName}`}
      actions={
        isArchived ? (
          <span className="badge badge-archive" style={{ padding: "6px 11px" }}>
            <LockIcon size={14} />
            <span>Arsip · Hanya Baca</span>
          </span>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {canEdit ? (
              <button
                type="button"
                className="btn btn-sand btn-sm"
                onClick={() => setEditOpen(true)}
              >
                <EditIcon size={14} />
                <span>Ubah Kegiatan</span>
              </button>
            ) : null}
            {canArchive ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setArchiveOpen(true)}
              >
                <LockIcon size={14} />
                <span>Arsipkan</span>
              </button>
            ) : null}
          </div>
        )
      }
    >
      <datalist id="member-name-suggestions">
        {suggestedMemberNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href={resolveHref("/")}>Dashboard</Link>
        <ChevronRightIcon size={14} />
        <Link href={resolveHref("/kegiatan")}>Program &amp; Kegiatan</Link>
        <ChevronRightIcon size={14} />
        <span style={{ color: "var(--ink-primary)", fontWeight: 600 }}>
          {activity.title}
        </span>
      </nav>

      {statusError ? (
        <div className="info-callout danger" role="alert">
          <AlertIcon size={16} style={{ flexShrink: 0 }} />
          <span>{statusError}</span>
        </div>
      ) : null}

      {isArchived ? (
        <div className="detail-banner" role="note">
          <LockIcon size={16} style={{ flexShrink: 0 }} />
          <span>
            Kegiatan ini berada di <strong>Arsip In-App (Hanya Baca)</strong>
            {archivedAtDate
              ? ` sejak ${formatIndonesianDate(archivedAtDate)}`
              : ""}
            . Pengarsipan bersifat permanen — seluruh riwayat tetap dapat dilihat
            namun tidak dapat diubah.
          </span>
        </div>
      ) : !canEdit ? (
        <div className="detail-banner" role="note">
          <LockIcon size={16} style={{ flexShrink: 0 }} />
          <span>
            Anda memiliki akses baca (<strong>{activeRoleLabel}</strong>) pada
            kegiatan ini. Perubahan atau pengarsipan hanya dapat dilakukan oleh
            admin ruang kerja.
          </span>
        </div>
      ) : null}

      {!isArchived && health.warningState === "needs_attention" ? (
        <div
          className="detail-banner warn"
          role="alert"
          style={{ justifyContent: "space-between", flexWrap: "wrap" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AlertIcon size={16} style={{ flexShrink: 0 }} />
            <span>
              <strong>Event Health — Perlu Perhatian:</strong> terdapat{" "}
              <strong className="tabular-nums">
                {health.overdueIncompleteCount} tugas
              </strong>{" "}
              yang melewati tenggat dan belum selesai.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setActiveTab("tasks");
              setSelectedDivisionId("all");
              setUrgencyFilter("overdue");
              tasksPanelRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              });
            }}
          >
            Saring Tugas Terlambat
          </button>
        </div>
      ) : null}

      <section className="panel" aria-label="Ringkasan kegiatan dan Event Health">
        <div className="detail-header-panel">
          <div className="detail-header-top">
            <div className="detail-header-info">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <h2 className="detail-title">{activity.title}</h2>
                <ActivityStatusBadge status={activity.status} />
              </div>
              <p className="detail-description">
                {activity.description ||
                  "Belum ada deskripsi ringkas untuk kegiatan ini."}
              </p>
            </div>

            {canEdit ? (
              <div className="detail-controls">
                <label htmlFor="detail-status-select" className="sr-only">
                  Ubah status kegiatan
                </label>
                <select
                  id="detail-status-select"
                  className="select"
                  style={{ width: "auto", minWidth: 170 }}
                  value={activity.status}
                  disabled={isArchived || statusUpdating}
                  onChange={(e) =>
                    void handleStatusChange(e.target.value as DemoActivityStatus)
                  }
                >
                  <option value="planned">Status: Direncanakan</option>
                  <option value="active">Status: Aktif</option>
                  <option value="completed">Status: Selesai</option>
                  <option value="archived">Status: Diarsipkan...</option>
                </select>
              </div>
            ) : null}
          </div>

          <div className="detail-meta-grid">
            <div className="meta-item">
              <span className="meta-label">Jadwal Pelaksanaan</span>
              <span className="meta-value tabular-nums">
                {formatDateRange(activity.startDate, activity.endDate)}
              </span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Lokasi</span>
              <span className="meta-value">
                {activity.location || "Lokasi belum ditentukan"}
              </span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Ketua Panitia</span>
              <span className="meta-value">{activity.chairName}</span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Event Health</span>
              <div style={{ marginTop: 2 }}>
                <EventHealthProgress health={health} showBadge={true} />
                {health.cancelledCount > 0 ? (
                  <div style={{ marginTop: 4 }}>
                    <span className="kpi-meta">
                      {health.cancelledCount} dibatalkan (tidak masuk hitungan)
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div
            className={`guidance-box ${supportiveGuidance.tone}`}
            role="note"
            aria-label="Rekomendasi langkah koordinasi Event Health"
          >
            <div className="guidance-box-head">
              <strong className="guidance-box-title">
                {supportiveGuidance.headline}
              </strong>
              {!isArchived ? (
                <Link
                  href={resolveHref("/beban-kerja")}
                  className="btn btn-secondary btn-sm"
                >
                  Buka Pantauan Beban
                </Link>
              ) : null}
            </div>
            <ul className="guidance-box-list">
              {supportiveGuidance.suggestions.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Operate-mode section tabs — eliminates 5-panel vertical overload */}
      <div className="detail-tabs" role="group" aria-label="Bagian detail kegiatan">
        <button
          type="button"
          className={`detail-tab-btn ${activeTab === "tasks" ? "active" : ""}`}
          aria-pressed={activeTab === "tasks"}
          onClick={() => setActiveTab("tasks")}
        >
          <span>Tugas &amp; Divisi</span>
          <span className="detail-tab-count">{activity.tasks.length}</span>
        </button>
        <button
          type="button"
          className={`detail-tab-btn ${activeTab === "documents" ? "active" : ""}`}
          aria-pressed={activeTab === "documents"}
          onClick={() => setActiveTab("documents")}
        >
          <span>Cloud Document</span>
          <span className="detail-tab-count">{activity.documents.length}</span>
        </button>
        <button
          type="button"
          className={`detail-tab-btn ${activeTab === "committee" ? "active" : ""}`}
          aria-pressed={activeTab === "committee"}
          onClick={() => setActiveTab("committee")}
        >
          <span>Kepanitiaan</span>
          {!isProduction ? (
            <span className="detail-tab-count">{committeeMembers.length}</span>
          ) : null}
        </button>
      </div>

      {activeTab === "tasks" ? (
        <div className="detail-layout">
          <section
            ref={tasksPanelRef}
            className="panel"
            aria-labelledby="tasks-heading"
          >
            <div className="panel-header">
              <div>
                <h2 id="tasks-heading" className="panel-title">
                  Task and Monitoring
                </h2>
                <p className="panel-subtitle">
                  Centang atau ubah tugas untuk langsung memperbarui Event Health.
                </p>
              </div>
              {canEdit ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={activity.divisions.length === 0}
                  title={
                    activity.divisions.length === 0
                      ? "Tambahkan divisi terlebih dahulu sebelum membuat tugas"
                      : undefined
                  }
                  onClick={() => {
                    const nextOpen = !showAddTask;
                    closeAllInlineEditors();
                    setShowAddTask(nextOpen);
                    setTaskError(null);
                  }}
                >
                  <PlusIcon size={14} />
                  <span>{showAddTask ? "Tutup Form" : "Tambah Tugas"}</span>
                </button>
              ) : null}
            </div>

            {taskActionError ? (
              <div style={{ padding: "12px 18px 0" }}>
                <div className="info-callout danger" role="alert">
                  <AlertIcon size={15} style={{ flexShrink: 0 }} />
                  <span>{taskActionError}</span>
                </div>
              </div>
            ) : null}

            <div
              style={{
                padding: "10px 18px",
                borderBottom: "1px solid var(--border-subtle)",
                backgroundColor: "var(--bg-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div
                className="filter-tabs"
                role="group"
                aria-label="Filter status tugas"
              >
                {[
                  { id: "all" as const, label: "Semua", count: activity.tasks.length },
                  {
                    id: "overdue" as const,
                    label: "Terlambat",
                    count: overdueTasksCount,
                  },
                  { id: "open" as const, label: "Aktif", count: openTasksCount },
                  { id: "done" as const, label: "Selesai", count: doneTasksCount },
                ].map((chip) => {
                  const active = urgencyFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={active}
                      className={`filter-tab ${active ? "active" : ""}`}
                      onClick={() => setUrgencyFilter(chip.id)}
                    >
                      <span>{chip.label}</span>
                      <span className="filter-tab-count">{chip.count}</span>
                    </button>
                  );
                })}
              </div>

              {activity.divisions.length > 0 ? (
                <div
                  className="filter-tabs"
                  role="group"
                  aria-label="Filter tugas berdasarkan divisi"
                >
                  <button
                    type="button"
                    aria-pressed={selectedDivisionId === "all"}
                    className={`filter-tab ${selectedDivisionId === "all" ? "active" : ""}`}
                    onClick={() => setSelectedDivisionId("all")}
                  >
                    <span>Semua Divisi</span>
                    <span className="filter-tab-count">{activity.tasks.length}</span>
                  </button>
                  {activity.divisions.map((div) => {
                    const count = activity.tasks.filter(
                      (t) => t.divisionId === div.id
                    ).length;
                    const active = selectedDivisionId === div.id;
                    return (
                      <button
                        key={div.id}
                        type="button"
                        aria-pressed={active}
                        className={`filter-tab ${active ? "active" : ""}`}
                        onClick={() => setSelectedDivisionId(div.id)}
                      >
                        <span>{div.name}</span>
                        <span className="filter-tab-count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {showAddTask && canEdit ? (
              <form
                className="inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitNewTask(false);
                }}
                noValidate
              >
                {taskError ? (
                  <div className="inline-form-full field-error" role="alert">
                    {taskError}
                  </div>
                ) : null}
                <div className="field-group inline-form-full">
                  <label htmlFor="new-task-title" className="field-label">
                    Nama Tugas
                  </label>
                  <input
                    ref={newTaskTitleRef}
                    id="new-task-title"
                    type="text"
                    className="input"
                    placeholder="Contoh: Finalisasi daftar hadir peserta dan sertifikat"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="new-task-div" className="field-label">
                    Divisi
                  </label>
                  <select
                    id="new-task-div"
                    className="select"
                    value={effectiveDivisionId}
                    onChange={(e) => setTaskDivisionId(e.target.value)}
                  >
                    {activity.divisions.map((div) => (
                      <option key={div.id} value={div.id}>
                        {div.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="new-task-pic" className="field-label">
                    Penanggung Jawab (PIC)
                  </label>
                  <input
                    id="new-task-pic"
                    type="text"
                    list="member-name-suggestions"
                    className="input"
                    placeholder="Pilih atau ketik nama anggota"
                    value={taskAssignee}
                    onChange={(e) => setTaskAssignee(e.target.value)}
                    required
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="new-task-due" className="field-label">
                    Tenggat
                  </label>
                  <input
                    id="new-task-due"
                    type="date"
                    className="input tabular-nums"
                    value={effectiveTaskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    required
                  />
                </div>
                <div className="inline-form-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={taskSubmitting}
                    onClick={() => setShowAddTask(false)}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={taskSubmitting}
                    onClick={() => void submitNewTask(true)}
                  >
                    Simpan &amp; Tambah Lagi
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={taskSubmitting}
                  >
                    {taskSubmitting ? "Menyimpan..." : "Simpan Tugas"}
                  </button>
                </div>
              </form>
            ) : null}

            {filteredTasks.length === 0 ? (
              <div className="empty-state">
                <h3 className="empty-title">
                  {activity.divisions.length === 0
                    ? "Tambahkan divisi terlebih dahulu"
                    : "Tidak ada tugas pada filter ini"}
                </h3>
                <p className="empty-desc">
                  {isArchived
                    ? "Tidak ada catatan tugas pada filter ini."
                    : activity.divisions.length === 0
                      ? "Buat minimal satu divisi kepanitiaan sebelum menambahkan tugas."
                      : urgencyFilter !== "all" || selectedDivisionId !== "all"
                        ? "Ubah filter status atau divisi untuk melihat seluruh tugas."
                        : canEdit
                          ? "Tambahkan tugas baru agar progres divisi dan Event Health dapat dipantau."
                          : "Belum ada tugas tercatat pada kegiatan ini."}
                </p>
                {urgencyFilter !== "all" || selectedDivisionId !== "all" ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 6 }}
                    onClick={() => {
                      setUrgencyFilter("all");
                      setSelectedDivisionId("all");
                    }}
                  >
                    Tampilkan Semua Tugas
                  </button>
                ) : null}
              </div>
            ) : (
              <div>
                {filteredTasks.map((task) => {
                  const overdue =
                    !isArchived && isTaskOverdue(task, referenceDate);
                  const daysDelta = diffIsoDays(task.dueDate, referenceDate);
                  const isDone = task.status === "done";
                  const isCancelled = task.status === "cancelled";
                  const taskBusy = busyTaskId === task.id;
                  const isEditingThis = editingTaskId === task.id;

                  return (
                    <div key={task.id}>
                      <div className="task-row">
                        <div className="task-left">
                          <input
                            type="checkbox"
                            className="task-checkbox"
                            checked={isDone}
                            disabled={
                              !canEdit || isArchived || isCancelled || taskBusy
                            }
                            aria-label={`Tandai tugas "${task.title}" selesai`}
                            onChange={(e) =>
                              void handleTaskStatusChange(
                                task.id,
                                e.target.checked ? "done" : "in_progress"
                              )
                            }
                          />
                          <div style={{ minWidth: 0 }}>
                            <div
                              className={`task-title ${isDone ? "done" : ""} ${isCancelled ? "cancelled" : ""}`}
                            >
                              {task.title}
                            </div>
                            <div className="task-meta">
                              <span>
                                {divisionMap.get(task.divisionId) ?? "Umum"}
                              </span>
                              <span>PIC: {task.assigneeName}</span>
                              <span className="tabular-nums">
                                Tenggat: {formatIndonesianDate(task.dueDate)}
                              </span>
                              {overdue ? (
                                <span className="badge badge-warn">
                                  {formatRelativeDueLabel(daysDelta)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="task-right">
                          <label
                            htmlFor={`task-status-${task.id}`}
                            className="sr-only"
                          >
                            Status tugas {task.title}
                          </label>
                          <select
                            id={`task-status-${task.id}`}
                            className="select task-status-select"
                            value={task.status}
                            disabled={!canEdit || isArchived || taskBusy}
                            onChange={(e) =>
                              void handleTaskStatusChange(
                                task.id,
                                e.target.value as DemoTaskStatus
                              )
                            }
                          >
                            <option value="todo">Belum Mulai</option>
                            <option value="in_progress">Berjalan</option>
                            <option value="done">Selesai</option>
                            <option value="cancelled">Dibatalkan</option>
                          </select>

                          {canEdit && !isArchived ? (
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Ubah rincian tugas ${task.title}`}
                              title="Ubah tugas"
                              onClick={() => {
                                if (isEditingThis) {
                                  setEditingTaskId(null);
                                  return;
                                }
                                closeAllInlineEditors();
                                setEditingTaskId(task.id);
                                setEditTaskTitle(task.title);
                                setEditTaskDivisionId(task.divisionId);
                                setEditTaskAssignee(task.assigneeName);
                                setEditTaskDueDate(task.dueDate);
                                setTaskActionError(null);
                              }}
                            >
                              <EditIcon size={14} />
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {isEditingThis && canEdit ? (
                        <form
                          className="inline-edit-box"
                          onSubmit={(e) => void handleSaveTaskEdit(e, task.id)}
                          noValidate
                        >
                          <div className="field-group inline-form-full">
                            <label
                              htmlFor={`edit-task-title-${task.id}`}
                              className="field-label"
                            >
                              Ubah Nama Tugas
                            </label>
                            <input
                              id={`edit-task-title-${task.id}`}
                              type="text"
                              className="input"
                              value={editTaskTitle}
                              onChange={(e) => setEditTaskTitle(e.target.value)}
                              disabled={editTaskSubmitting}
                              required
                            />
                          </div>
                          <div className="field-group">
                            <label
                              htmlFor={`edit-task-div-${task.id}`}
                              className="field-label"
                            >
                              Divisi
                            </label>
                            <select
                              id={`edit-task-div-${task.id}`}
                              className="select"
                              value={editTaskDivisionId}
                              onChange={(e) =>
                                setEditTaskDivisionId(e.target.value)
                              }
                              disabled={editTaskSubmitting}
                            >
                              {activity.divisions.map((div) => (
                                <option key={div.id} value={div.id}>
                                  {div.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="field-group">
                            <label
                              htmlFor={`edit-task-pic-${task.id}`}
                              className="field-label"
                            >
                              Penanggung Jawab (PIC)
                            </label>
                            <input
                              id={`edit-task-pic-${task.id}`}
                              type="text"
                              list="member-name-suggestions"
                              className="input"
                              value={editTaskAssignee}
                              onChange={(e) =>
                                setEditTaskAssignee(e.target.value)
                              }
                              disabled={editTaskSubmitting}
                              required
                            />
                          </div>
                          <div className="field-group">
                            <label
                              htmlFor={`edit-task-due-${task.id}`}
                              className="field-label"
                            >
                              Tenggat
                            </label>
                            <input
                              id={`edit-task-due-${task.id}`}
                              type="date"
                              className="input tabular-nums"
                              value={editTaskDueDate}
                              onChange={(e) =>
                                setEditTaskDueDate(e.target.value)
                              }
                              disabled={editTaskSubmitting}
                              required
                            />
                          </div>
                          <div className="inline-form-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={editTaskSubmitting}
                              onClick={() => setEditingTaskId(null)}
                            >
                              Batal
                            </button>
                            <button
                              type="submit"
                              className="btn btn-primary btn-sm"
                              disabled={editTaskSubmitting}
                            >
                              {editTaskSubmitting
                                ? "Menyimpan..."
                                : "Simpan Perubahan"}
                            </button>
                          </div>
                        </form>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="divisions-heading">
            <div className="panel-header">
              <div>
                <h2 id="divisions-heading" className="panel-title">
                  Divisi Kepanitiaan
                </h2>
                <p className="panel-subtitle">
                  Pilih divisi untuk menyaring daftar tugas.
                </p>
              </div>
              {canEdit ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    const nextOpen = !showAddDivision;
                    closeAllInlineEditors();
                    setShowAddDivision(nextOpen);
                    setDivisionError(null);
                  }}
                >
                  <PlusIcon size={14} />
                  <span>{showAddDivision ? "Tutup" : "Tambah Divisi"}</span>
                </button>
              ) : null}
            </div>

            {divisionError ? (
              <div style={{ padding: "12px 18px 0" }}>
                <div className="info-callout danger" role="alert">
                  <AlertIcon size={15} style={{ flexShrink: 0 }} />
                  <span>{divisionError}</span>
                </div>
              </div>
            ) : null}

            {showAddDivision && canEdit ? (
              <form
                className="inline-form"
                onSubmit={(e) => void handleAddDivision(e)}
                noValidate
              >
                <div className="field-group inline-form-full">
                  <label htmlFor="new-div-name" className="field-label">
                    Nama Divisi Kustom
                  </label>
                  <input
                    id="new-div-name"
                    type="text"
                    className="input"
                    placeholder="Contoh: Humas & Sponsorship"
                    value={divisionName}
                    onChange={(e) => setDivisionName(e.target.value)}
                    disabled={divisionSubmitting}
                    required
                  />
                </div>
                {isProduction ? (
                  <div className="field-group inline-form-full">
                    <label htmlFor="new-div-coord" className="field-label">
                      Koordinator (Opsional)
                    </label>
                    <input
                      id="new-div-coord"
                      type="text"
                      list="member-name-suggestions"
                      className="input"
                      placeholder="Contoh: Sinta Dewi"
                      value={divisionCoordinator}
                      onChange={(e) => setDivisionCoordinator(e.target.value)}
                      disabled={divisionSubmitting}
                    />
                  </div>
                ) : null}
                <div className="inline-form-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={divisionSubmitting}
                    onClick={() => setShowAddDivision(false)}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={divisionSubmitting}
                  >
                    {divisionSubmitting ? "Menyimpan..." : "Simpan Divisi"}
                  </button>
                </div>
              </form>
            ) : null}

            {activity.divisions.length === 0 ? (
              <div className="empty-state">
                <h3 className="empty-title">Belum ada divisi kustom</h3>
                <p className="empty-desc">
                  {canEdit
                    ? "Tambahkan divisi kepanitiaan (misalnya Acara, Humas, Logistik) untuk mulai mengelola tugas."
                    : "Belum ada divisi yang dikonfigurasi pada kegiatan ini."}
                </p>
              </div>
            ) : (
              <div>
                {activity.divisions.map((division) => {
                  const divTasks = activity.tasks.filter(
                    (task) => task.divisionId === division.id
                  );
                  const divHealth = calculateEventHealth(divTasks, referenceDate, {
                    isArchived,
                  });
                  const prodDiv = prodDivisionById.get(division.id);
                  const coordinatorName = isProduction
                    ? prodDiv?.coordinatorName
                    : division.coordinatorMemberId
                      ? memberMap.get(division.coordinatorMemberId)?.name
                      : null;
                  const isSelected = selectedDivisionId === division.id;
                  const isEditingThis = editingDivisionId === division.id;
                  const canDeleteDiv = isProduction
                    ? Boolean(prodDiv?.canDelete)
                    : canEdit &&
                      activity.divisions.length > 1 &&
                      divTasks.length === 0;

                  return (
                    <div key={division.id}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "stretch",
                          borderBottom: "1px solid var(--border-subtle)",
                        }}
                      >
                        <button
                          type="button"
                          className={`division-item ${isSelected ? "selected" : ""}`}
                          style={{ borderBottom: "none", flex: 1 }}
                          onClick={() => handleSelectDivision(division.id)}
                          aria-pressed={isSelected}
                        >
                          <div className="division-top">
                            <span className="division-name">{division.name}</span>
                            <span
                              className="progress-percent tabular-nums"
                              style={{ fontSize: "0.75rem" }}
                            >
                              {divHealth.completionPercentage === null
                                ? "—"
                                : `${divHealth.completionPercentage}%`}
                            </span>
                          </div>
                          <div className="division-meta">
                            Koordinator: {coordinatorName || "Belum ditetapkan"} ·{" "}
                            <span className="tabular-nums">
                              {!isProduction
                                ? `${division.memberIds.length} anggota · `
                                : ""}
                              {divHealth.completedCount}/
                              {divHealth.nonCancelledCount} tugas
                            </span>
                          </div>
                          <div className="progress-track">
                            <div
                              className={`progress-fill ${
                                divHealth.warningState === "needs_attention"
                                  ? "warn"
                                  : isArchived
                                    ? "archive"
                                    : ""
                              }`}
                              style={{
                                width: `${divHealth.completionPercentage ?? 0}%`,
                              }}
                            />
                          </div>
                        </button>

                        {canEdit && !isArchived ? (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 2,
                              paddingRight: 10,
                              backgroundColor: isSelected
                                ? "var(--accent-forest-soft)"
                                : "transparent",
                            }}
                          >
                            <button
                              type="button"
                              className="icon-btn"
                              title="Ubah divisi"
                              aria-label={`Ubah divisi ${division.name}`}
                              onClick={() => {
                                if (isEditingThis) {
                                  setEditingDivisionId(null);
                                  return;
                                }
                                closeAllInlineEditors();
                                setEditingDivisionId(division.id);
                                setEditDivName(division.name);
                                setEditDivCoordinator(coordinatorName ?? "");
                                setDivisionError(null);
                              }}
                            >
                              <EditIcon size={14} />
                            </button>
                            {canDeleteDiv ? (
                              <button
                                type="button"
                                className="icon-btn icon-btn-danger"
                                title="Hapus divisi kosong"
                                aria-label={`Hapus divisi ${division.name}`}
                                onClick={() => {
                                  setConfirmError(null);
                                  setConfirmState({
                                    kind: "division",
                                    id: division.id,
                                    title: division.name,
                                  });
                                }}
                              >
                                <TrashIcon size={14} />
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      {isEditingThis && canEdit ? (
                        <form
                          className="inline-edit-box"
                          onSubmit={(e) =>
                            void handleSaveDivisionEdit(e, division.id)
                          }
                          noValidate
                        >
                          <div className="field-group inline-form-full">
                            <label
                              htmlFor={`edit-div-name-${division.id}`}
                              className="field-label"
                            >
                              Nama Divisi
                            </label>
                            <input
                              id={`edit-div-name-${division.id}`}
                              type="text"
                              className="input"
                              value={editDivName}
                              onChange={(e) => setEditDivName(e.target.value)}
                              disabled={editDivSubmitting}
                              required
                            />
                          </div>
                          {isProduction ? (
                            <div className="field-group inline-form-full">
                              <label
                                htmlFor={`edit-div-coord-${division.id}`}
                                className="field-label"
                              >
                                Koordinator (Opsional)
                              </label>
                              <input
                                id={`edit-div-coord-${division.id}`}
                                type="text"
                                list="member-name-suggestions"
                                className="input"
                                value={editDivCoordinator}
                                onChange={(e) =>
                                  setEditDivCoordinator(e.target.value)
                                }
                                disabled={editDivSubmitting}
                              />
                            </div>
                          ) : null}
                          <div className="inline-form-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={editDivSubmitting}
                              onClick={() => setEditingDivisionId(null)}
                            >
                              Batal
                            </button>
                            <button
                              type="submit"
                              className="btn btn-primary btn-sm"
                              disabled={editDivSubmitting}
                            >
                              {editDivSubmitting ? "Menyimpan..." : "Simpan"}
                            </button>
                          </div>
                        </form>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {activeTab === "documents" ? (
        <section className="panel" aria-labelledby="docs-heading">
          <div className="panel-header">
            <div>
              <h2 id="docs-heading" className="panel-title">
                Cloud Document Kegiatan
              </h2>
              <p className="panel-subtitle">
                Tautkan berkas Google Drive, Docs, atau Notion (Proposal, Surat, Notulen, LPJ) agar tersusun rapi.
              </p>
            </div>
            {canEdit ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const nextOpen = !showAddDoc;
                  closeAllInlineEditors();
                  setShowAddDoc(nextOpen);
                  setDocError(null);
                }}
              >
                <PlusIcon size={14} />
                <span>{showAddDoc ? "Tutup Form" : "Tambah Tautan"}</span>
              </button>
            ) : null}
          </div>

          {showAddDoc && canEdit ? (
            <form
              className="inline-form"
              onSubmit={(e) => void handleAddDocument(e)}
              noValidate
            >
              {docError ? (
                <div className="inline-form-full field-error" role="alert">
                  {docError}
                </div>
              ) : null}
              <div className="field-group inline-form-full">
                <label htmlFor="doc-title" className="field-label">
                  Judul Dokumen
                </label>
                <input
                  id="doc-title"
                  type="text"
                  className="input"
                  placeholder="Contoh: Notulen Rapat Pleno Divisi Acara"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  disabled={docSubmitting}
                  required
                />
              </div>
              <div className="field-group">
                <label htmlFor="doc-cat" className="field-label">
                  Kategori
                </label>
                {isProduction ? (
                  <select
                    id="doc-cat"
                    className="select"
                    value={prodDocCategory}
                    onChange={(e) =>
                      setProdDocCategory(e.target.value as DocumentCategory)
                    }
                    disabled={docSubmitting}
                  >
                    {DOCUMENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {DOCUMENT_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    id="doc-cat"
                    className="select"
                    value={docCategory}
                    onChange={(e) =>
                      setDocCategory(e.target.value as DemoDocumentCategory)
                    }
                  >
                    <option value="Proposal">Proposal</option>
                    <option value="Surat">Surat</option>
                    <option value="Notulen">Notulen</option>
                    <option value="LPJ">LPJ</option>
                  </select>
                )}
              </div>
              <div className="field-group">
                <label htmlFor="doc-vis" className="field-label">
                  Visibilitas
                </label>
                {isProduction ? (
                  <select
                    id="doc-vis"
                    className="select"
                    value={prodDocVisibility}
                    onChange={(e) =>
                      setProdDocVisibility(
                        e.target.value as DocumentVisibility
                      )
                    }
                    disabled={docSubmitting}
                  >
                    {DOCUMENT_VISIBILITIES.map((vis) => (
                      <option key={vis} value={vis}>
                        {DOCUMENT_VISIBILITY_LABELS[vis]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    id="doc-vis"
                    className="select"
                    value={docVisibility}
                    onChange={(e) =>
                      setDocVisibility(
                        e.target.value as DemoDocumentLink["visibility"]
                      )
                    }
                  >
                    <option value="Seluruh Panitia">Seluruh Panitia</option>
                    <option value="Pengurus & Koordinator">
                      Pengurus &amp; Koordinator
                    </option>
                    <option value="Internal Organisasi">
                      Internal Organisasi
                    </option>
                  </select>
                )}
              </div>
              <div className="field-group inline-form-full">
                <label htmlFor="doc-url" className="field-label">
                  Tautan Eksternal (Google Drive / Docs)
                </label>
                <input
                  id="doc-url"
                  type="url"
                  className="input"
                  placeholder="https://drive.google.com/..."
                  value={docUrl}
                  onChange={(e) => setDocUrl(e.target.value)}
                  disabled={docSubmitting}
                  required
                />
              </div>
              {isProduction ? (
                <div className="field-group inline-form-full">
                  <label htmlFor="doc-notes" className="field-label">
                    Catatan Versi (Opsional)
                  </label>
                  <input
                    id="doc-notes"
                    type="text"
                    className="input"
                    placeholder="Contoh: Revisi final siap tanda tangan"
                    value={docNotes}
                    onChange={(e) => setDocNotes(e.target.value)}
                    disabled={docSubmitting}
                  />
                </div>
              ) : null}
              <div className="inline-form-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={docSubmitting}
                  onClick={() => setShowAddDoc(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={docSubmitting}
                >
                  {docSubmitting ? "Menyimpan..." : "Simpan Tautan"}
                </button>
              </div>
            </form>
          ) : null}

          {activity.documents.length === 0 ? (
            <div className="empty-state">
              <h3 className="empty-title">Belum ada tautan dokumen</h3>
              <p className="empty-desc">
                Hubungkan tautan Proposal, Surat, Notulen, atau LPJ dari Google Drive agar mudah ditemukan seluruh panitia.
              </p>
            </div>
          ) : (
            <div>
              {activity.documents.map((doc) => {
                const prodDoc = prodDocumentById.get(doc.id);
                const visibilityLabel = prodDoc
                  ? DOCUMENT_VISIBILITY_LABELS[prodDoc.visibility]
                  : doc.visibility;
                const host = extractDomainHost(doc.url);
                const isSimulatedDoc =
                  !isProduction && isSimulatedDemoDocUrl(doc.url);
                const isEditingThis = editingDocId === doc.id;
                const canDeleteDoc = isProduction
                  ? Boolean(prodDoc?.canDelete)
                  : canEdit && !isArchived;

                return (
                  <div key={doc.id}>
                    <div className="doc-row">
                      <div
                        style={{
                          minWidth: 0,
                          display: "flex",
                          flexDirection: "column",
                          gap: 5,
                          flex: 1,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "baseline",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            style={{
                              fontSize: "0.9rem",
                              fontWeight: 600,
                              color: "var(--ink-primary)",
                            }}
                          >
                            {doc.title}
                          </span>
                          {host ? <span className="doc-domain">{host}</span> : null}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <DocumentCategoryBadge category={doc.category} />
                          <span className="badge badge-neutral">
                            {visibilityLabel}
                          </span>
                          {isSimulatedDoc ? (
                            <span
                              className="badge badge-archive"
                              title="Tautan contoh khusus Mode Demo (bukan berkas Google Drive sungguhan)"
                            >
                              Tautan Simulasi
                            </span>
                          ) : null}
                          <span className="deadline-meta tabular-nums">
                            Diperbarui {formatIndonesianDate(doc.updatedAt)}
                          </span>
                        </div>
                        {prodDoc?.notes ? (
                          <span
                            style={{
                              fontSize: "0.78rem",
                              color: "var(--ink-secondary)",
                            }}
                          >
                            {prodDoc.notes}
                          </span>
                        ) : null}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          flexShrink: 0,
                        }}
                      >
                        {isSimulatedDoc ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              showNotice(
                                `"${doc.title}" menggunakan tautan simulasi Mode Demo. Tambahkan tautan HTTPS Anda sendiri untuk membuka dokumen langsung.`
                              )
                            }
                          >
                            <span>Simulasi</span>
                          </button>
                        ) : (
                          <a
                            href={doc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-secondary btn-sm"
                          >
                            <span>Buka</span>
                            <ExternalLinkIcon size={13} />
                          </a>
                        )}
                        {canEdit && !isArchived ? (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Ubah tautan dokumen"
                            aria-label={`Ubah tautan ${doc.title}`}
                            onClick={() => {
                              if (isEditingThis) {
                                setEditingDocId(null);
                                return;
                              }
                              closeAllInlineEditors();
                              setEditingDocId(doc.id);
                              setEditDocTitle(doc.title);
                              setEditDocUrl(doc.url);
                              setEditDocCategory(doc.category);
                              setEditDocVisibility(doc.visibility);
                              if (prodDoc) {
                                setEditProdDocCategory(prodDoc.category);
                                setEditProdDocVisibility(prodDoc.visibility);
                                setEditDocNotes(prodDoc.notes ?? "");
                              }
                              setDocError(null);
                            }}
                          >
                            <EditIcon size={14} />
                          </button>
                        ) : null}
                        {canDeleteDoc ? (
                          <button
                            type="button"
                            className="icon-btn icon-btn-danger"
                            title="Hapus tautan dokumen"
                            aria-label={`Hapus tautan ${doc.title}`}
                            onClick={() => {
                              setConfirmError(null);
                              setConfirmState({
                                kind: "document",
                                id: doc.id,
                                title: doc.title,
                              });
                            }}
                          >
                            <TrashIcon size={14} />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {isEditingThis && canEdit ? (
                      <form
                        className="inline-edit-box"
                        onSubmit={(e) => void handleSaveDocEdit(e, doc.id)}
                        noValidate
                      >
                        {docError ? (
                          <div className="inline-form-full field-error" role="alert">
                            {docError}
                          </div>
                        ) : null}
                        <div className="field-group inline-form-full">
                          <label
                            htmlFor={`edit-doc-title-${doc.id}`}
                            className="field-label"
                          >
                            Judul Dokumen
                          </label>
                          <input
                            id={`edit-doc-title-${doc.id}`}
                            type="text"
                            className="input"
                            value={editDocTitle}
                            onChange={(e) => setEditDocTitle(e.target.value)}
                            disabled={editDocSubmitting}
                            required
                          />
                        </div>
                        <div className="field-group">
                          <label
                            htmlFor={`edit-doc-cat-${doc.id}`}
                            className="field-label"
                          >
                            Kategori
                          </label>
                          {isProduction ? (
                            <select
                              id={`edit-doc-cat-${doc.id}`}
                              className="select"
                              value={editProdDocCategory}
                              onChange={(e) =>
                                setEditProdDocCategory(
                                  e.target.value as DocumentCategory
                                )
                              }
                              disabled={editDocSubmitting}
                            >
                              {DOCUMENT_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {DOCUMENT_CATEGORY_LABELS[cat]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <select
                              id={`edit-doc-cat-${doc.id}`}
                              className="select"
                              value={editDocCategory}
                              onChange={(e) =>
                                setEditDocCategory(
                                  e.target.value as DemoDocumentCategory
                                )
                              }
                            >
                              <option value="Proposal">Proposal</option>
                              <option value="Surat">Surat</option>
                              <option value="Notulen">Notulen</option>
                              <option value="LPJ">LPJ</option>
                            </select>
                          )}
                        </div>
                        <div className="field-group">
                          <label
                            htmlFor={`edit-doc-vis-${doc.id}`}
                            className="field-label"
                          >
                            Visibilitas
                          </label>
                          {isProduction ? (
                            <select
                              id={`edit-doc-vis-${doc.id}`}
                              className="select"
                              value={editProdDocVisibility}
                              onChange={(e) =>
                                setEditProdDocVisibility(
                                  e.target.value as DocumentVisibility
                                )
                              }
                              disabled={editDocSubmitting}
                            >
                              {DOCUMENT_VISIBILITIES.map((vis) => (
                                <option key={vis} value={vis}>
                                  {DOCUMENT_VISIBILITY_LABELS[vis]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <select
                              id={`edit-doc-vis-${doc.id}`}
                              className="select"
                              value={editDocVisibility}
                              onChange={(e) =>
                                setEditDocVisibility(
                                  e.target.value as DemoDocumentLink["visibility"]
                                )
                              }
                            >
                              <option value="Seluruh Panitia">
                                Seluruh Panitia
                              </option>
                              <option value="Pengurus & Koordinator">
                                Pengurus &amp; Koordinator
                              </option>
                              <option value="Internal Organisasi">
                                Internal Organisasi
                              </option>
                            </select>
                          )}
                        </div>
                        <div className="field-group inline-form-full">
                          <label
                            htmlFor={`edit-doc-url-${doc.id}`}
                            className="field-label"
                          >
                            Tautan Eksternal
                          </label>
                          <input
                            id={`edit-doc-url-${doc.id}`}
                            type="url"
                            className="input"
                            value={editDocUrl}
                            onChange={(e) => setEditDocUrl(e.target.value)}
                            disabled={editDocSubmitting}
                            required
                          />
                        </div>
                        {isProduction ? (
                          <div className="field-group inline-form-full">
                            <label
                              htmlFor={`edit-doc-notes-${doc.id}`}
                              className="field-label"
                            >
                              Catatan Versi (Opsional)
                            </label>
                            <input
                              id={`edit-doc-notes-${doc.id}`}
                              type="text"
                              className="input"
                              value={editDocNotes}
                              onChange={(e) => setEditDocNotes(e.target.value)}
                              disabled={editDocSubmitting}
                            />
                          </div>
                        ) : null}
                        <div className="inline-form-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={editDocSubmitting}
                            onClick={() => setEditingDocId(null)}
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            className="btn btn-primary btn-sm"
                            disabled={editDocSubmitting}
                          >
                            {editDocSubmitting
                              ? "Menyimpan..."
                              : "Simpan Perubahan"}
                          </button>
                        </div>
                      </form>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {activeTab === "committee" ? (
        <section className="panel" aria-labelledby="members-heading">
          <div className="panel-header">
            <div>
              <h2 id="members-heading" className="panel-title">
                Susunan Kepanitiaan
                {!isProduction ? (
                  <>
                    {" "}
                    <span
                      className="tabular-nums"
                      style={{ color: "var(--ink-muted)", fontWeight: 500 }}
                    >
                      ({committeeMembers.length})
                    </span>
                  </>
                ) : null}
              </h2>
              <p className="panel-subtitle">
                {isProduction
                  ? "Keanggotaan dan peran dikelola terpusat melalui halaman Anggota & Peran ruang kerja."
                  : "Panitia eksternal hanya memiliki akses pada kegiatan yang diundang."}
              </p>
            </div>
            <Link
              href={resolveHref("/anggota")}
              className="btn btn-secondary btn-sm"
            >
              Kelola Anggota Ruang Kerja
            </Link>
          </div>

          {committeeMembers.length === 0 ? (
            <div className="empty-state">
              <h3 className="empty-title">
                {isProduction
                  ? "Daftar anggota ruang kerja"
                  : "Belum ada anggota tertaut"}
              </h3>
              <p className="empty-desc">
                {isProduction
                  ? "Buka halaman Anggota & Peran untuk mengundang pengurus, mengatur peran, atau meninjau anggota aktif ruang kerja ini."
                  : "Kegiatan ini belum memiliki anggota kepanitiaan contoh yang ditugaskan."}
              </p>
              {isProduction ? (
                <Link
                  href={resolveHref("/anggota")}
                  className="btn btn-primary btn-sm"
                  style={{ marginTop: 6 }}
                >
                  Buka Anggota &amp; Peran
                </Link>
              ) : null}
            </div>
          ) : (
            <div>
              {committeeMembers.map((member) => {
                const memberDivisions = activity.divisions
                  .filter(
                    (div) =>
                      div.coordinatorMemberId === member.id ||
                      div.memberIds.includes(member.id)
                  )
                  .map((div) => div.name);

                return (
                  <div key={member.id} className="member-row">
                    <div
                      style={{
                        minWidth: 0,
                        display: "flex",
                        flexDirection: "column",
                        gap: 3,
                      }}
                    >
                      <span style={{ fontSize: "0.875rem", fontWeight: 600 }}>
                        {member.name}
                      </span>
                      <span className="deadline-meta">
                        {memberDivisions.length > 0
                          ? memberDivisions.join(", ")
                          : member.department}
                      </span>
                      {member.isExternal ? (
                        <span
                          style={{
                            fontSize: "0.75rem",
                            color: "var(--status-warn-text)",
                          }}
                        >
                          Isolasi akses: hanya kegiatan ini
                        </span>
                      ) : null}
                    </div>
                    <span
                      className={`badge ${member.isExternal ? "badge-warn" : "badge-archive"}`}
                    >
                      {member.role}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      <ActivityFormModal
        isOpen={editOpen && canEdit}
        mode="edit"
        runtimeMode={runtimeMode}
        initialActivity={activity}
        defaultPeriod={data.organization.activePeriod}
        defaultStartDate={activity.startDate}
        defaultEndDate={activity.endDate}
        onClose={() => setEditOpen(false)}
        onCreate={createActivity}
        onUpdate={async (id, input) => {
          const res = await updateActivity(id, input);
          if (res.ok && isProduction) {
            await loadProductionDetail();
          }
          return res;
        }}
      />

      <ArchiveActivityDialog
        activity={
          archiveOpen && canArchive
            ? {
                id: activity.id,
                title: activity.title,
                incompleteTasksCount,
                overdueTasksCount: health.overdueIncompleteCount,
              }
            : null
        }
        onCancel={() => setArchiveOpen(false)}
        onConfirm={async (id) => {
          const res = await archiveActivity(id);
          if (res.ok && isProduction) {
            await loadProductionDetail();
          }
          return res;
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={
          confirmState?.kind === "division"
            ? "Hapus Divisi?"
            : "Hapus Tautan Dokumen?"
        }
        description={
          confirmState?.kind === "division"
            ? `Divisi "${confirmState.title}" akan dihapus dari kegiatan ini. Tindakan ini tidak memengaruhi dokumen atau kegiatan lain.`
            : `Tautan dokumen "${confirmState?.title ?? ""}" akan dihapus dari daftar Cloud Document kegiatan ini. Berkas asli di Google Drive Anda tetap aman.`
        }
        confirmLabel={
          confirmState?.kind === "division" ? "Hapus Divisi" : "Hapus Tautan"
        }
        loading={confirmLoading}
        error={confirmError}
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => {
          if (!confirmLoading) {
            setConfirmState(null);
            setConfirmError(null);
          }
        }}
      />
    </AppShell>
  );
}

export default function KegiatanDetailPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Memuat Kegiatan...">
          <div className="panel">
            <div className="skeleton-list">
              <div className="skeleton-row">
                <div className="skeleton-line lg w-60" />
                <div className="skeleton-line w-80" />
              </div>
            </div>
          </div>
        </AppShell>
      }
    >
      <KegiatanDetailContent />
    </Suspense>
  );
}
