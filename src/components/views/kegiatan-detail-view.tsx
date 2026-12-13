"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ActivityFormModal,
  ArchiveActivityDialog,
} from "@/components/activity-modal";
import { AppShell } from "@/components/app-shell";
import {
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
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_VISIBILITY_LABELS,
} from "@/lib/api/documents";
import {
  apiCreateActivityDivision,
  apiCreateActivityTask,
  apiDeleteActivityDivision,
  apiListActivityDivisions,
  apiListActivityTasks,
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

export default function KegiatanDetailPage() {
  const params = useParams<{ id: string }>();
  const activityId = typeof params.id === "string" ? params.id : "";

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
    addTask,
    addDocumentLink,
  } = useDemoWorkspace();

  const isProduction = runtimeMode === "production_auth";

  // Dedicated detail fetch in production_auth so direct loads and concurrent archive states stay authoritative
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

  const scopeKey = activeWorkspace ? `${activeWorkspace.id}:${activityId}` : null;

  const loadProductionDetail = useCallback(async () => {
    if (!isProduction || sessionStatus !== "authenticated" || !activeWorkspace || !activityId) {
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
  }, [isProduction, prodDetail, prodDetailScopeKey, scopeKey, getProductionActivityMeta, activityId]);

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

  const [selectedDivisionId, setSelectedDivisionId] = useState<string>("all");
  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);

  // Inline add division state (production_auth)
  const [showAddDivision, setShowAddDivision] = useState(false);
  const [divisionName, setDivisionName] = useState("");
  const [divisionCoordinator, setDivisionCoordinator] = useState("");
  const [divisionSubmitting, setDivisionSubmitting] = useState(false);
  const [divisionError, setDivisionError] = useState<string | null>(null);
  const [deletingDivisionId, setDeletingDivisionId] = useState<string | null>(
    null
  );

  // Inline add task state
  const [showAddTask, setShowAddTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDivisionId, setTaskDivisionId] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskDueDate, setTaskDueDate] = useState(() => addDaysToIso(referenceDate, 5));
  const [taskSubmitting, setTaskSubmitting] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [taskActionError, setTaskActionError] = useState<string | null>(null);

  // Inline add document link state
  const [showAddDoc, setShowAddDoc] = useState(false);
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
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  const memberMap = useMemo(
    () => new Map(data.members.map((member) => [member.id, member])),
    [data.members],
  );

  if (isProduction && detailLoading && !activity) {
    return (
      <AppShell title="Detail Kegiatan">
        <div className="panel">
          <div className="empty-state" role="status" aria-live="polite">
            <p className="empty-desc">Memuat detail kegiatan...</p>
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
            <Link href={resolveHref("/kegiatan")} className="btn btn-primary btn-sm" style={{ marginTop: 8 }}>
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
    : false;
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

  const filteredTasks =
    selectedDivisionId === "all"
      ? activity.tasks
      : activity.tasks.filter((task) => task.divisionId === selectedDivisionId);

  const assignedMemberIds = new Set<string>();
  for (const div of activity.divisions) {
    if (div.coordinatorMemberId) assignedMemberIds.add(div.coordinatorMemberId);
    for (const memberId of div.memberIds) {
      assignedMemberIds.add(memberId);
    }
  }
  for (const extId of activity.externalMemberIds) {
    assignedMemberIds.add(extId);
  }

  const committeeMembers = Array.from(assignedMemberIds)
    .map((id) => memberMap.get(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  const effectiveDivisionId =
    taskDivisionId && activity.divisions.some((d) => d.id === taskDivisionId)
      ? taskDivisionId
      : (activity.divisions[0]?.id ?? "");

  const handleAddDivision = async (event: FormEvent) => {
    event.preventDefault();
    if (!isProduction || !activeWorkspace || isArchived || !canEdit || divisionSubmitting) {
      return;
    }
    const trimmedName = divisionName.trim();
    if (trimmedName.length < 2) {
      setDivisionError("Nama divisi minimal 2 karakter.");
      return;
    }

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

  const handleDeleteDivision = async (divisionId: string) => {
    if (!isProduction || !activeWorkspace || isArchived || !canEdit || deletingDivisionId) {
      return;
    }
    setDeletingDivisionId(divisionId);
    setDivisionError(null);
    try {
      await apiDeleteActivityDivision(
        activeWorkspace.id,
        activity.id,
        divisionId
      );
      if (selectedDivisionId === divisionId) {
        setSelectedDivisionId("all");
      }
      await Promise.all([loadProductionDetail(), reloadActivities()]);
    } catch (error) {
      setDivisionError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal menghapus divisi."
      );
    } finally {
      setDeletingDivisionId(null);
    }
  };

  const handleAddTask = async (event: FormEvent) => {
    event.preventDefault();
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
    if (!taskDueDate) {
      setTaskError("Tenggat tugas wajib diisi.");
      return;
    }

    if (!isProduction) {
      addTask(activity.id, {
        divisionId: effectiveDivisionId,
        title: taskTitle,
        assigneeName: taskAssignee,
        dueDate: taskDueDate,
        status: "todo",
      });
      setTaskTitle("");
      setTaskAssignee("");
      setTaskError(null);
      setShowAddTask(false);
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
        dueDate: taskDueDate,
        status: "todo",
      });
      setTaskTitle("");
      setTaskAssignee("");
      setShowAddTask(false);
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

  const prodDocumentById = new Map(
    scopedProdDocuments.map((doc) => [doc.id, doc])
  );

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

  const handleDeleteDocument = async (docId: string) => {
    if (!isProduction || !activeWorkspace || isArchived || !canEdit || deletingDocId) {
      return;
    }
    setDeletingDocId(docId);
    setDocError(null);
    try {
      await apiDeleteActivityDocument(activeWorkspace.id, activity.id, docId);
      await Promise.all([loadProductionDetail(), reloadActivities()]);
    } catch (error) {
      setDocError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal menghapus tautan dokumen."
      );
    } finally {
      setDeletingDocId(null);
    }
  };

  const handleStatusChange = async (nextStatus: DemoActivityStatus) => {
    if (isArchived || !canEdit || statusUpdating) return;
    if (isProduction && nextStatus === "archived") {
      setArchiveOpen(true);
      return;
    }
    setStatusUpdating(true);
    try {
      await updateActivityStatus(activity.id, nextStatus);
      if (isProduction) {
        await loadProductionDetail();
      }
    } finally {
      setStatusUpdating(false);
    }
  };

  return (
    <AppShell
      title="Detail Kegiatan"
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
                className="btn btn-secondary"
                onClick={() => setEditOpen(true)}
              >
                <EditIcon size={15} />
                <span>Ubah Kegiatan</span>
              </button>
            ) : null}
            {canArchive ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setArchiveOpen(true)}
              >
                <LockIcon size={15} />
                <span>Arsipkan</span>
              </button>
            ) : null}
          </div>
        )
      }
    >
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href={resolveHref("/")}>Dashboard</Link>
        <ChevronRightIcon size={14} />
        <Link href={resolveHref("/kegiatan")}>Program &amp; Kegiatan</Link>
        <ChevronRightIcon size={14} />
        <span style={{ color: "var(--ink-primary)", fontWeight: 550 }}>
          {activity.title}
        </span>
      </nav>

      {isArchived ? (
        <div className="detail-banner" role="note">
          <LockIcon size={16} style={{ flexShrink: 0 }} />
          <span>
            Kegiatan ini berada di <strong>Arsip In-App (Hanya Baca)</strong>
            {archivedAtDate
              ? ` sejak ${formatIndonesianDate(archivedAtDate)}`
              : ""}
            . Pengarsipan bersifat permanen — data kegiatan tetap dapat dilihat
            namun tidak dapat diubah.
          </span>
        </div>
      ) : isProduction && !canEdit ? (
        <div className="detail-banner" role="note">
          <LockIcon size={16} style={{ flexShrink: 0 }} />
          <span>
            Anda memiliki akses baca (<strong>Anggota Internal</strong>) pada
            kegiatan ini. Perubahan atau pengarsipan hanya dapat dilakukan oleh
            admin ruang kerja.
          </span>
        </div>
      ) : null}

      {!isArchived && health.warningState === "needs_attention" ? (
        <div className="detail-banner warn" role="alert">
          <AlertIcon size={16} style={{ flexShrink: 0 }} />
          <span>
            <strong>Event Health — Perlu Perhatian:</strong> terdapat{" "}
            <strong className="tabular-nums">{health.overdueIncompleteCount} tugas</strong>{" "}
            yang melewati tenggat dan belum selesai.
          </span>
        </div>
      ) : null}

      <section className="panel" aria-label="Ringkasan kegiatan dan Event Health">
        <div className="detail-header-panel">
          <div className="detail-header-top">
            <div className="detail-header-info">
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <h2 className="detail-title">{activity.title}</h2>
                <ActivityStatusBadge status={activity.status} />
              </div>
              <p className="detail-description">
                {activity.description || "Belum ada deskripsi ringkas untuk kegiatan ini."}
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
                  style={{ width: "auto", minWidth: 165 }}
                  value={activity.status}
                  disabled={isArchived || statusUpdating}
                  onChange={(e) =>
                    void handleStatusChange(e.target.value as DemoActivityStatus)
                  }
                >
                  <option value="planned">Status: Direncanakan</option>
                  <option value="active">Status: Aktif</option>
                  <option value="completed">Status: Selesai</option>
                  {!isProduction ? (
                    <option value="archived">Status: Diarsipkan</option>
                  ) : null}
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
                      {health.cancelledCount} dibatalkan (dikecualikan)
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="detail-layout">
        <div className="stack-col">
          <section className="panel" aria-labelledby="tasks-heading">
            <div className="panel-header">
              <div>
                <h2 id="tasks-heading" className="panel-title">
                  Task and Monitoring
                </h2>
                <p className="panel-subtitle">
                  Perbarui status tugas untuk langsung menghitung ulang Event Health dan Dashboard.
                </p>
              </div>
              {canEdit ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={activity.divisions.length === 0}
                  title={
                    activity.divisions.length === 0
                      ? "Tambahkan divisi terlebih dahulu pada panel Divisi Kepanitiaan"
                      : undefined
                  }
                  onClick={() => {
                    setShowAddTask((prev) => !prev);
                    setTaskError(null);
                  }}
                >
                  <PlusIcon size={14} />
                  <span>{showAddTask ? "Tutup Form" : "Tambah Tugas"}</span>
                </button>
              ) : null}
            </div>

            {taskActionError ? (
              <div
                className="detail-banner"
                role="alert"
                style={{
                  margin: "12px 18px 0 18px",
                  borderColor: "var(--status-danger-border)",
                  backgroundColor: "var(--status-danger-bg)",
                  color: "var(--status-danger-text)",
                }}
              >
                <AlertIcon size={15} style={{ flexShrink: 0 }} />
                <span>{taskActionError}</span>
              </div>
            ) : null}

            {activity.divisions.length > 0 ? (
              <div
                style={{
                  padding: "10px 18px",
                  borderBottom: "1px solid var(--border-subtle)",
                  backgroundColor: "#fafbf8",
                }}
              >
                <div className="filter-tabs" role="tablist" aria-label="Filter tugas berdasarkan divisi">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedDivisionId === "all"}
                    className={`filter-tab ${selectedDivisionId === "all" ? "active" : ""}`}
                    onClick={() => setSelectedDivisionId("all")}
                  >
                    <span>Semua Divisi</span>
                    <span className="filter-tab-count">{activity.tasks.length}</span>
                  </button>
                  {activity.divisions.map((div) => {
                    const count = activity.tasks.filter((t) => t.divisionId === div.id).length;
                    const active = selectedDivisionId === div.id;
                    return (
                      <button
                        key={div.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={`filter-tab ${active ? "active" : ""}`}
                        onClick={() => setSelectedDivisionId(div.id)}
                      >
                        <span>{div.name}</span>
                        <span className="filter-tab-count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {showAddTask && canEdit ? (
              <form
                className="inline-form"
                onSubmit={(e) => void handleAddTask(e)}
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
                    className="input"
                    placeholder="Nama anggota"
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
                    value={taskDueDate}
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
                    : "Belum ada tugas pada tampilan ini"}
                </h3>
                <p className="empty-desc">
                  {isArchived
                    ? "Tidak ada catatan tugas pada divisi ini."
                    : activity.divisions.length === 0
                      ? "Buat minimal satu divisi kustom pada panel Divisi Kepanitiaan sebelum menambahkan tugas."
                      : canEdit
                        ? "Tambahkan tugas baru agar progres divisi dan Event Health dapat dipantau."
                        : "Belum ada tugas tercatat pada divisi ini."}
                </p>
              </div>
            ) : (
              <div>
                {filteredTasks.map((task) => {
                  const overdue = !isArchived && isTaskOverdue(task, referenceDate);
                  const daysDelta = diffIsoDays(task.dueDate, referenceDate);
                  const isDone = task.status === "done";
                  const isCancelled = task.status === "cancelled";
                  const taskBusy = busyTaskId === task.id;

                  return (
                    <div key={task.id} className="task-row">
                      <div className="task-left">
                        <input
                          type="checkbox"
                          className="task-checkbox"
                          checked={isDone}
                          disabled={!canEdit || isArchived || isCancelled || taskBusy}
                          aria-label={`Tandai tugas "${task.title}" selesai`}
                          onChange={(e) =>
                            void handleTaskStatusChange(
                              task.id,
                              e.target.checked ? "done" : "in_progress",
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
                            <span>{divisionMap.get(task.divisionId) ?? "Umum"}</span>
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
                        <label htmlFor={`task-status-${task.id}`} className="sr-only">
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
                              e.target.value as DemoTaskStatus,
                            )
                          }
                        >
                          <option value="todo">Belum Mulai</option>
                          <option value="in_progress">Berjalan</option>
                          <option value="done">Selesai</option>
                          <option value="cancelled">Dibatalkan</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="docs-heading">
            <div className="panel-header">
              <div>
                <h2 id="docs-heading" className="panel-title">
                  Cloud Document
                </h2>
                <p className="panel-subtitle">
                  Metadata dan tautan eksternal (Proposal, Surat, Notulen, LPJ). Unggah berkas biner tidak aktif pada MVP.
                </p>
              </div>
              {canEdit ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setShowAddDoc((prev) => !prev);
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
                  return (
                    <div key={doc.id} className="doc-row">
                      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <DocumentCategoryBadge category={doc.category} />
                          <span style={{ fontSize: "0.875rem", fontWeight: 550 }}>
                            {doc.title}
                          </span>
                        </div>
                        <span className="deadline-meta tabular-nums">
                          Akses: {visibilityLabel} · Diperbarui {formatIndonesianDate(doc.updatedAt)}
                        </span>
                        {prodDoc?.notes ? (
                          <span style={{ fontSize: "0.76rem", color: "var(--ink-secondary)" }}>
                            {prodDoc.notes}
                          </span>
                        ) : null}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="doc-link"
                        >
                          <span>Buka Tautan</span>
                          <ExternalLinkIcon size={13} />
                        </a>
                        {isProduction && prodDoc?.canDelete ? (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Hapus tautan dokumen"
                            aria-label={`Hapus tautan ${doc.title}`}
                            disabled={deletingDocId === doc.id}
                            onClick={() => void handleDeleteDocument(doc.id)}
                          >
                            <TrashIcon size={14} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="stack-col">
          <section className="panel" aria-labelledby="divisions-heading">
            <div className="panel-header">
              <div>
                <h2 id="divisions-heading" className="panel-title">
                  Divisi Kepanitiaan
                </h2>
                <p className="panel-subtitle">
                  Klik divisi untuk menyaring daftar tugas di samping.
                </p>
              </div>
              {isProduction && canEdit ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setShowAddDivision((prev) => !prev);
                    setDivisionError(null);
                  }}
                >
                  <PlusIcon size={14} />
                  <span>{showAddDivision ? "Tutup" : "Tambah Divisi"}</span>
                </button>
              ) : null}
            </div>

            {divisionError ? (
              <div
                className="detail-banner"
                role="alert"
                style={{
                  margin: "12px 18px 0 18px",
                  borderColor: "var(--status-danger-border)",
                  backgroundColor: "var(--status-danger-bg)",
                  color: "var(--status-danger-text)",
                }}
              >
                <AlertIcon size={15} style={{ flexShrink: 0 }} />
                <span>{divisionError}</span>
              </div>
            ) : null}

            {isProduction && showAddDivision && canEdit ? (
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
                <div className="field-group inline-form-full">
                  <label htmlFor="new-div-coord" className="field-label">
                    Koordinator (Opsional)
                  </label>
                  <input
                    id="new-div-coord"
                    type="text"
                    className="input"
                    placeholder="Contoh: Sinta Dewi"
                    value={divisionCoordinator}
                    onChange={(e) => setDivisionCoordinator(e.target.value)}
                    disabled={divisionSubmitting}
                  />
                </div>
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
                    ? "Tambahkan divisi kepanitiaan (misalnya Acara, Humas, Logistik) untuk mulai mengelola tugas dan Event Health."
                    : "Belum ada divisi kustom yang dikonfigurasi pada kegiatan ini."}
                </p>
              </div>
            ) : (
              <div>
                {activity.divisions.map((division) => {
                  const divTasks = activity.tasks.filter(
                    (task) => task.divisionId === division.id,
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

                  return (
                    <div
                      key={division.id}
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
                        onClick={() =>
                          setSelectedDivisionId((prev) =>
                            prev === division.id ? "all" : division.id,
                          )
                        }
                        aria-pressed={isSelected}
                      >
                        <div className="division-top">
                          <span className="division-name">{division.name}</span>
                          <span className="progress-percent tabular-nums" style={{ fontSize: "0.75rem" }}>
                            {divHealth.completionPercentage === null
                              ? "—"
                              : `${divHealth.completionPercentage}%`}
                          </span>
                        </div>
                        <div className="division-meta">
                          Koordinator: {coordinatorName || "Belum ditetapkan"} ·{" "}
                          <span className="tabular-nums">
                            {!isProduction ? `${division.memberIds.length} anggota · ` : ""}
                            {divHealth.completedCount}/{divHealth.nonCancelledCount} tugas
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
                            style={{ width: `${divHealth.completionPercentage ?? 0}%` }}
                          />
                        </div>
                      </button>

                      {isProduction && prodDiv?.canDelete ? (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            paddingRight: 12,
                            backgroundColor: isSelected
                              ? "var(--accent-forest-soft)"
                              : "transparent",
                          }}
                        >
                          <button
                            type="button"
                            className="icon-btn"
                            title="Hapus divisi kosong"
                            aria-label={`Hapus divisi ${division.name}`}
                            disabled={deletingDivisionId === division.id}
                            onClick={() => void handleDeleteDivision(division.id)}
                          >
                            <TrashIcon size={14} />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="members-heading">
            <div className="panel-header">
              <div>
                <h2 id="members-heading" className="panel-title">
                  Susunan Kepanitiaan
                  {!isProduction ? (
                    <>
                      {" "}
                      <span className="tabular-nums" style={{ color: "var(--ink-muted)", fontWeight: 500 }}>
                        ({committeeMembers.length})
                      </span>
                    </>
                  ) : null}
                </h2>
                <p className="panel-subtitle">
                  {isProduction
                    ? "Modul penugasan anggota per kegiatan belum tersedia pada tahap ini."
                    : "Panitia eksternal hanya memiliki akses pada kegiatan yang diundang."}
                </p>
              </div>
            </div>

            {committeeMembers.length === 0 ? (
              <div className="empty-state">
                <h3 className="empty-title">
                  {isProduction
                    ? "Penugasan kepanitiaan belum aktif"
                    : "Belum ada anggota tertaut"}
                </h3>
                <p className="empty-desc">
                  {isProduction
                    ? "Undangan koordinator, anggota internal, dan panitia eksternal per kegiatan akan tersedia pada milestone berikutnya."
                    : "Kegiatan baru ini belum memiliki anggota kepanitiaan contoh yang ditugaskan."}
                </p>
              </div>
            ) : (
              <div>
                {committeeMembers.map((member) => {
                  const memberDivisions = activity.divisions
                    .filter(
                      (div) =>
                        div.coordinatorMemberId === member.id ||
                        div.memberIds.includes(member.id),
                    )
                    .map((div) => div.name);

                  return (
                    <div key={member.id} className="member-row">
                      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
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
        </div>
      </div>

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

      {isProduction ? (
        <ArchiveActivityDialog
          activity={archiveOpen && canArchive ? activity : null}
          onCancel={() => setArchiveOpen(false)}
          onConfirm={async (id) => {
            const res = await archiveActivity(id);
            if (res.ok) {
              await loadProductionDetail();
            }
            return res;
          }}
        />
      ) : null}
    </AppShell>
  );
}
