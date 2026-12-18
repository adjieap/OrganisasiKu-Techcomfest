"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import {
  DOMAIN_ROLE_LABELS,
  useDemoWorkspace,
} from "@/components/demo-provider";
import {
  AlertIcon,
  ArrowRightIcon,
  CheckSquareIcon,
  LockIcon,
  RefreshIcon,
} from "@/components/icons";
import { apiGetMyWorkspaceTasks, apiUpdateActivityTask } from "@/lib/api/tasks";
import { ClientApiError } from "@/lib/auth/client";
import {
  diffIsoDays,
  formatIndonesianDate,
  formatRelativeDueLabel,
} from "@/lib/demo";
import type { TaskStatus } from "@/types/domain";
import {
  computeMyTasksOverview,
  type MyTasksOverviewDTO,
  type RawTaskForWorkload,
  type WorkloadHeuristicLevel,
  type WorkloadTaskItemDTO,
} from "@/types/workload";

type MyTaskStatusFilter = "all" | "overdue" | "due7" | "active" | "done";

function levelBadgeClass(level: WorkloadHeuristicLevel): string {
  switch (level) {
    case "padat":
      return "badge badge-warn";
    case "terukur":
      return "badge badge-info";
    case "ringan":
      return "badge badge-ok";
  }
}

export default function MyTasksView() {
  const {
    runtimeMode,
    resolveHref,
    user,
    activeWorkspace,
    canCreateActivity,
    data,
    referenceDate,
    updateTaskStatus,
    reloadActivities,
    showNotice,
  } = useDemoWorkspace();

  const isProduction = runtimeMode === "production_auth";
  const activeWorkspaceId = isProduction ? (activeWorkspace?.id ?? null) : null;

  const [activityFilter, setActivityFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<MyTaskStatusFilter>("all");

  const [prodOverview, setProdOverview] = useState<MyTasksOverviewDTO | null>(
    null
  );
  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const reloadMyTasks = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!activeWorkspaceId) return;
    const controller = new AbortController();
    let active = true;

    async function fetchMyTasks() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const fetched = await apiGetMyWorkspaceTasks(
          activeWorkspaceId!,
          {
            activityId: activityFilter !== "all" ? activityFilter : undefined,
          },
          { signal: controller.signal }
        );
        if (!active || controller.signal.aborted) return;
        setProdOverview(fetched);
        setLoadedWorkspaceId(activeWorkspaceId);
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        setErrorMessage(
          error instanceof ClientApiError
            ? error.message
            : "Gagal memuat daftar tugas pribadi Anda."
        );
      } finally {
        if (active && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchMyTasks();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeWorkspaceId, activityFilter, reloadNonce]);

  const demoOverview = useMemo<MyTasksOverviewDTO | null>(() => {
    if (isProduction) return null;
    const nonArchived = data.activities.filter((a) => a.status !== "archived");
    const divisionNameMap = new Map(
      nonArchived.flatMap((a) => a.divisions.map((d) => [d.id, d.name]))
    );
    const tasks: RawTaskForWorkload[] = nonArchived.flatMap((a) =>
      a.tasks.map((t) => ({
        id: t.id,
        activityId: a.id,
        activityTitle: a.title,
        divisionId: t.divisionId,
        divisionName: divisionNameMap.get(t.divisionId) ?? "Umum",
        title: t.title,
        assigneeName: t.assigneeName,
        assigneeUserId: null,
        dueDate: t.dueDate,
        status: t.status,
      }))
    );

    return computeMyTasksOverview({
      tasks,
      actorUserId: user?.userId ?? "demo-user",
      actorName: user?.name ?? "",
      referenceDate,
      canUpdateTaskStatus: canCreateActivity,
      activityIdFilter: activityFilter !== "all" ? activityFilter : null,
    });
  }, [
    isProduction,
    data.activities,
    user?.userId,
    user?.name,
    referenceDate,
    canCreateActivity,
    activityFilter,
  ]);

  const overview = isProduction
    ? loadedWorkspaceId === activeWorkspaceId
      ? prodOverview
      : null
    : demoOverview;

  const effectiveRefDate = overview?.referenceDate ?? referenceDate;
  const activeRoleLabel = activeWorkspace
    ? DOMAIN_ROLE_LABELS[activeWorkspace.role]
    : "Anggota";

  const filteredTasks = useMemo(() => {
    const all = overview?.tasks ?? [];
    return all.filter((task) => {
      if (statusFilter === "overdue") return task.isOverdue;
      if (statusFilter === "due7") return task.isDueWithin7Days;
      if (statusFilter === "active") {
        return task.status === "todo" || task.status === "in_progress";
      }
      if (statusFilter === "done") return task.status === "done";
      return true;
    });
  }, [overview, statusFilter]);

  const statusCounts = useMemo(() => {
    const all = overview?.tasks ?? [];
    return {
      all: all.length,
      overdue: all.filter((t) => t.isOverdue).length,
      due7: all.filter((t) => t.isDueWithin7Days).length,
      active: all.filter((t) => t.status === "todo" || t.status === "in_progress")
        .length,
      done: all.filter((t) => t.status === "done").length,
    };
  }, [overview]);

  const handleStatusChange = async (
    task: WorkloadTaskItemDTO,
    nextStatus: TaskStatus
  ) => {
    if (!overview?.canUpdateTaskStatus || busyTaskId) return;
    if (!isProduction) {
      updateTaskStatus(task.activityId, task.id, nextStatus);
      return;
    }
    if (!activeWorkspace) return;
    setBusyTaskId(task.id);
    setActionError(null);
    try {
      await apiUpdateActivityTask(activeWorkspace.id, task.activityId, task.id, {
        status: nextStatus,
      });
      showNotice(`Status tugas "${task.title}" berhasil diperbarui.`);
      reloadMyTasks();
      await reloadActivities();
    } catch (error) {
      setActionError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal memperbarui status tugas."
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <AppShell
      title="Tugas Saya"
      subtitle={
        user && activeWorkspace
          ? `${user.name} · Tanggung jawab lintas kegiatan di ${activeWorkspace.name}`
          : "Daftar tugas pribadi lintas kegiatan"
      }
      actions={
        <Link href={resolveHref("/beban-kerja")} className="btn btn-secondary btn-sm">
          <span>Pantauan Beban</span>
          <ArrowRightIcon size={14} />
        </Link>
      }
    >
      {overview && !overview.canUpdateTaskStatus ? (
        <div className="detail-banner" role="note">
          <LockIcon size={16} style={{ flexShrink: 0 }} />
          <span>
            Anda melihat daftar tugas pribadi dengan peran{" "}
            <strong>{activeRoleLabel}</strong> (hanya baca). Perubahan status
            tugas mengikuti izin tulis ruang kerja Anda.
          </span>
        </div>
      ) : null}

      <section className="kpi-strip" aria-label="Ringkasan tugas pribadi Anda">
        <div className="kpi-cell">
          <span className="kpi-label">Tugas Aktif Anda</span>
          <div className="kpi-value-row">
            <span className="kpi-value">
              {overview ? overview.activeTasksCount : "—"}
            </span>
            {overview ? (
              <span className={levelBadgeClass(overview.loadLevel)}>
                {overview.loadLabel}
              </span>
            ) : null}
          </div>
          <span className="kpi-meta">Indikator heuristik beban tugas pribadi</span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Tenggat ≤ 7 Hari</span>
          <div className="kpi-value-row">
            <span className="kpi-value">
              {overview ? overview.dueWithin7DaysCount : "—"}
            </span>
          </div>
          <span className="kpi-meta">Prioritas koordinasi minggu ini</span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Melewati Tenggat</span>
          <div className="kpi-value-row">
            <span className="kpi-value">
              {overview ? overview.overdueTasksCount : "—"}
            </span>
          </div>
          <span className="kpi-meta">Perlu segera ditindaklanjuti</span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Selesai</span>
          <div className="kpi-value-row">
            <span className="kpi-value">
              {overview ? overview.completedTasksCount : "—"}
            </span>
          </div>
          <span className="kpi-meta">Pada kegiatan belum diarsipkan</span>
        </div>
      </section>

      <section className="panel" aria-labelledby="my-tasks-heading">
        <div className="panel-header">
          <div>
            <h2 id="my-tasks-heading" className="panel-title">
              Prioritas Tugas Lintas Kegiatan{" "}
              <span
                className="tabular-nums"
                style={{ color: "var(--ink-muted)", fontWeight: 500 }}
              >
                ({filteredTasks.length})
              </span>
            </h2>
            <p className="panel-subtitle">
              Diurutkan otomatis dari tugas terlambat, sedang berjalan, hingga
              tenggat terdekat agar Anda tidak perlu membuka banyak daftar.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <label htmlFor="my-tasks-activity-filter" className="sr-only">
              Filter kegiatan
            </label>
            <select
              id="my-tasks-activity-filter"
              className="select"
              style={{ width: "auto", minWidth: 185 }}
              value={activityFilter}
              onChange={(e) => setActivityFilter(e.target.value)}
            >
              <option value="all">Semua Kegiatan</option>
              {(overview?.activities ?? []).map((act) => (
                <option key={act.id} value={act.id}>
                  {act.title}
                </option>
              ))}
            </select>
            {isProduction ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={reloadMyTasks}
                disabled={loading}
              >
                <RefreshIcon size={14} />
                <span>Muat Ulang</span>
              </button>
            ) : null}
          </div>
        </div>

        <div
          style={{
            padding: "10px 18px",
            borderBottom: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-subtle)",
          }}
        >
          <div
            className="filter-tabs"
            role="group"
            aria-label="Filter status tugas saya"
          >
            {(
              [
                { id: "all", label: "Semua" },
                { id: "overdue", label: "Terlambat" },
                { id: "due7", label: "Tenggat ≤ 7 Hari" },
                { id: "active", label: "Aktif" },
                { id: "done", label: "Selesai" },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  className={`filter-tab ${active ? "active" : ""}`}
                  onClick={() => setStatusFilter(tab.id)}
                >
                  <span>{tab.label}</span>
                  <span className="filter-tab-count">{statusCounts[tab.id]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {actionError ? (
          <div style={{ padding: "12px 18px 0" }}>
            <div className="info-callout danger" role="alert">
              <AlertIcon size={15} style={{ flexShrink: 0 }} />
              <span>{actionError}</span>
            </div>
          </div>
        ) : null}

        {errorMessage ? (
          <div className="empty-state" role="alert">
            <AlertIcon size={22} style={{ color: "var(--status-danger-text)" }} />
            <h3 className="empty-title">Gagal memuat Tugas Saya</h3>
            <p className="empty-desc">{errorMessage}</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginTop: 6 }}
              onClick={reloadMyTasks}
            >
              Coba Lagi
            </button>
          </div>
        ) : isProduction && loading && !overview ? (
          <div
            className="skeleton-list"
            role="status"
            aria-live="polite"
            aria-label="Memuat daftar tugas pribadi"
          >
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="skeleton-row">
                <div className="skeleton-line lg w-60" />
                <div className="skeleton-line w-80" />
              </div>
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="empty-state">
            <CheckSquareIcon size={24} style={{ color: "var(--ink-muted)" }} />
            <h3 className="empty-title">
              {statusFilter !== "all" || activityFilter !== "all"
                ? "Tidak ada tugas pada filter ini"
                : "Belum ada tugas yang ditugaskan kepada Anda"}
            </h3>
            <p className="empty-desc">
              {statusFilter !== "all" || activityFilter !== "all"
                ? "Atur ulang filter status atau kegiatan untuk melihat seluruh daftar tugas Anda."
                : "Saat Anda ditetapkan sebagai PIC pada kegiatan aktif, tugas akan muncul otomatis di sini."}
            </p>
            {statusFilter !== "all" || activityFilter !== "all" ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 8 }}
                onClick={() => {
                  setStatusFilter("all");
                  setActivityFilter("all");
                }}
              >
                Tampilkan Semua Tugas Saya
              </button>
            ) : (
              <Link
                href={resolveHref("/kegiatan")}
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 8 }}
              >
                Lihat Program &amp; Kegiatan
              </Link>
            )}
          </div>
        ) : (
          <div>
            {filteredTasks.map((task) => {
              const daysDelta = diffIsoDays(task.dueDate, effectiveRefDate);
              const isDone = task.status === "done";
              const isBusy = busyTaskId === task.id;
              return (
                <div key={task.id} className="task-row">
                  <div className="task-left">
                    <input
                      type="checkbox"
                      className="task-checkbox"
                      checked={isDone}
                      disabled={!overview?.canUpdateTaskStatus || isBusy}
                      aria-label={`Tandai tugas "${task.title}" selesai`}
                      onChange={(e) =>
                        void handleStatusChange(
                          task,
                          e.target.checked ? "done" : "in_progress"
                        )
                      }
                    />
                    <div style={{ minWidth: 0 }}>
                      <div className={`task-title ${isDone ? "done" : ""}`}>
                        {task.title}
                      </div>
                      <div className="task-meta">
                        <Link
                          href={resolveHref(`/kegiatan/${task.activityId}`)}
                          style={{
                            color: "var(--accent-forest)",
                            fontWeight: 600,
                          }}
                        >
                          {task.activityTitle}
                        </Link>
                        <span>{task.divisionName}</span>
                        <span className="tabular-nums">
                          Tenggat: {formatIndonesianDate(task.dueDate)}
                        </span>
                        {task.isOverdue ? (
                          <span className="badge badge-warn">
                            {formatRelativeDueLabel(daysDelta)}
                          </span>
                        ) : task.isDueWithin7Days ? (
                          <span className="badge badge-info">
                            {formatRelativeDueLabel(daysDelta)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="task-right">
                    <label
                      htmlFor={`my-task-status-${task.id}`}
                      className="sr-only"
                    >
                      Status tugas {task.title}
                    </label>
                    <select
                      id={`my-task-status-${task.id}`}
                      className="select task-status-select"
                      value={task.status}
                      disabled={!overview?.canUpdateTaskStatus || isBusy}
                      onChange={(e) =>
                        void handleStatusChange(
                          task,
                          e.target.value as TaskStatus
                        )
                      }
                    >
                      <option value="todo">Belum Mulai</option>
                      <option value="in_progress">Berjalan</option>
                      <option value="done">Selesai</option>
                      <option value="cancelled">Dibatalkan</option>
                    </select>
                    <Link
                      href={resolveHref(`/kegiatan/${task.activityId}`)}
                      className="btn btn-secondary btn-sm"
                    >
                      Kegiatan
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </AppShell>
  );
}
