"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ActivityFormModal } from "@/components/activity-modal";
import { AppShell } from "@/components/app-shell";
import { useDemoWorkspace } from "@/components/demo-provider";
import {
  AlertIcon,
  ArrowRightIcon,
  CalendarIcon,
  PlusIcon,
  RefreshIcon,
} from "@/components/icons";
import {
  ActivityStatusBadge,
  EventHealthProgress,
} from "@/components/status-badges";
import {
  apiGetWorkspaceDeadlines,
  toEventHealthSummary,
} from "@/lib/api/tasks";
import {
  addDaysToIso,
  calculateActivityHealth,
  calculateDashboardMetrics,
  deriveUpcomingDeadlines,
  diffIsoDays,
  formatDateRange,
  formatIndonesianDate,
  formatRelativeDueLabel,
} from "@/lib/demo";
import type { WorkspaceDeadlinesOverviewDTO } from "@/types/task";

export default function DashboardPage() {
  const {
    runtimeMode,
    resolveHref,
    activeWorkspace,
    data,
    prodActivities,
    getProductionActivityMeta,
    activitiesLoading,
    activitiesError,
    reloadActivities,
    canCreateActivity,
    referenceDate,
    createActivity,
    updateActivity,
  } = useDemoWorkspace();
  const [createOpen, setCreateOpen] = useState(false);
  const [deadlinesReloadKey, setDeadlinesReloadKey] = useState(0);
  const [deadlinesState, setDeadlinesState] = useState<{
    workspaceId: string;
    loading: boolean;
    error: string | null;
    overview: WorkspaceDeadlinesOverviewDTO | null;
  } | null>(null);

  const activeWorkspaceId =
    runtimeMode === "production_auth" ? (activeWorkspace?.id ?? null) : null;

  useEffect(() => {
    if (!activeWorkspaceId) return;
    const controller = new AbortController();
    let active = true;

    async function loadDeadlines() {
      setDeadlinesState((prev) => ({
        workspaceId: activeWorkspaceId!,
        loading: true,
        error: null,
        overview:
          prev && prev.workspaceId === activeWorkspaceId ? prev.overview : null,
      }));
      try {
        const overview = await apiGetWorkspaceDeadlines(activeWorkspaceId!, 6, {
          signal: controller.signal,
        });
        if (!active || controller.signal.aborted) return;
        setDeadlinesState({
          workspaceId: activeWorkspaceId!,
          loading: false,
          error: null,
          overview,
        });
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setDeadlinesState((prev) => ({
          workspaceId: activeWorkspaceId!,
          loading: false,
          error:
            err instanceof Error
              ? err.message
              : "Gagal memuat daftar tenggat tugas mendatang.",
          overview:
            prev && prev.workspaceId === activeWorkspaceId
              ? prev.overview
              : null,
        }));
      }
    }

    void loadDeadlines();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeWorkspaceId, prodActivities.length, deadlinesReloadKey]);

  const scopedDeadlinesState =
    deadlinesState && deadlinesState.workspaceId === activeWorkspaceId
      ? deadlinesState
      : null;
  const prodDeadlinesOverview = scopedDeadlinesState?.overview ?? null;
  const deadlinesLoading = Boolean(scopedDeadlinesState?.loading);
  const deadlinesError = scopedDeadlinesState?.error ?? null;

  const metrics = useMemo(() => {
    const base = calculateDashboardMetrics(data, referenceDate);
    if (runtimeMode !== "production_auth") return base;

    const needingAttention = prodActivities.filter(
      (a) => a.status === "active" && Boolean(a.health?.needsAttention)
    ).length;

    const overall = prodDeadlinesOverview?.overallHealth;
    return {
      ...base,
      activitiesNeedingAttention: needingAttention,
      overallCompletionPercentage: overall?.completionPercentage ?? null,
      overallCompletedTasks: overall?.completedTasks ?? 0,
      overallNonCancelledTasks: overall?.totalNonCancelledTasks ?? 0,
    };
  }, [data, referenceDate, runtimeMode, prodActivities, prodDeadlinesOverview]);

  const deadlines = useMemo(() => {
    if (runtimeMode !== "production_auth") {
      return deriveUpcomingDeadlines(data.activities, referenceDate, 6);
    }
    if (!prodDeadlinesOverview) return [];
    const refDate = prodDeadlinesOverview.referenceDate;
    return prodDeadlinesOverview.deadlines.map((d) => ({
      activityId: d.activityId,
      activityTitle: d.activityTitle,
      taskId: d.id,
      taskTitle: d.title,
      divisionName: d.divisionName,
      assigneeName: d.assigneeName,
      dueDate: d.dueDate,
      status: d.status,
      isOverdue: d.isOverdue,
      daysDelta: diffIsoDays(d.dueDate, refDate),
    }));
  }, [runtimeMode, data.activities, referenceDate, prodDeadlinesOverview]);

  const featuredActivities = useMemo(() => {
    const priorityOrder = { active: 0, planned: 1, completed: 2, archived: 3 } as const;
    return [...data.activities].sort((a, b) => {
      const diff = priorityOrder[a.status] - priorityOrder[b.status];
      if (diff !== 0) return diff;
      return a.startDate.localeCompare(b.startDate);
    });
  }, [data.activities]);

  const activeAndUpcoming = featuredActivities.filter(
    (item) => item.status === "active" || item.status === "planned",
  );
  const displayedActivities =
    activeAndUpcoming.length > 0 ? activeAndUpcoming : featuredActivities.slice(0, 4);

  return (
    <AppShell
      title="Dashboard"
      subtitle={`${data.organization.name} · Periode ${data.organization.activePeriod}`}
      actions={
        canCreateActivity ? (
          <button
            type="button"
            className="btn btn-sand"
            onClick={() => setCreateOpen(true)}
          >
            <PlusIcon size={15} />
            <span>Buat Kegiatan</span>
          </button>
        ) : undefined
      }
    >
      <section className="kpi-strip" aria-label="Ringkasan statistik organisasi">
        <div className="kpi-cell">
          <span className="kpi-label">Total Anggota</span>
          <div className="kpi-value-row">
            <span className="kpi-value">
              {runtimeMode === "production_auth"
                ? (activeWorkspace?.activeMemberCount ?? 0)
                : metrics.totalMembers}
            </span>
          </div>
          <span className="kpi-meta">
            {runtimeMode === "production_auth" ? (
              <Link
                href={resolveHref("/anggota")}
                style={{ color: "var(--accent-forest)", textDecoration: "none", fontWeight: 550 }}
              >
                Anggota aktif ruang kerja →
              </Link>
            ) : (
              `${metrics.internalMembers} internal · ${metrics.externalMembers} panitia eksternal`
            )}
          </span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Kegiatan Aktif</span>
          <div className="kpi-value-row">
            <span className="kpi-value">{metrics.activeActivitiesCount}</span>
            {metrics.activitiesNeedingAttention > 0 ? (
              <Link
                href={resolveHref("/kegiatan?status=active")}
                className="badge badge-warn kpi-badge-link"
                title="Lihat kegiatan aktif yang memiliki tugas terlambat"
              >
                {metrics.activitiesNeedingAttention} perlu perhatian →
              </Link>
            ) : (
              <span className="badge badge-ok">Sesuai jadwal</span>
            )}
          </div>
          <span className="kpi-meta">Sedang berjalan saat ini</span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Kegiatan Mendatang</span>
          <div className="kpi-value-row">
            <span className="kpi-value">{metrics.plannedActivitiesCount}</span>
          </div>
          <span className="kpi-meta">Status direncanakan</span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Progres Tugas Keseluruhan</span>
          <div className="kpi-value-row">
            <span className="kpi-value">
              {metrics.overallCompletionPercentage === null
                ? "—"
                : `${metrics.overallCompletionPercentage}%`}
            </span>
          </div>
          <span className="kpi-meta">
            {metrics.overallNonCancelledTasks === 0
              ? "Belum Ada Data — belum ada tugas aktif"
              : `${metrics.overallCompletedTasks} dari ${metrics.overallNonCancelledTasks} tugas selesai`}
          </span>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="panel" aria-labelledby="active-programs-heading">
          <div className="panel-header">
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h2 id="active-programs-heading" className="panel-title">
                  Program Kerja &amp; Kegiatan Berjalan
                </h2>
                <details className="help-details">
                  <summary aria-label="Penjelasan perhitungan Event Health">?</summary>
                  <div className="help-details-card">
                    <strong style={{ color: "var(--ink-primary)", display: "block", marginBottom: 4 }}>
                      Cara baca Event Health
                    </strong>
                    Persentase dihitung dari jumlah tugas selesai dibagi seluruh tugas aktif
                    (tugas yang dibatalkan tidak dihitung). Label{" "}
                    <strong>Perlu Perhatian</strong> muncul otomatis jika ada tugas belum selesai
                    yang melewati tenggat.
                  </div>
                </details>
              </div>
              <p className="panel-subtitle">
                Progres dihitung otomatis dari tugas aktif yang selesai pada setiap kegiatan.
              </p>
            </div>
            <Link href={resolveHref("/kegiatan")} className="btn btn-secondary btn-sm">
              <span>Lihat Semua</span>
              <ArrowRightIcon size={14} />
            </Link>
          </div>

          {runtimeMode === "production_auth" && activitiesError ? (
            <div className="empty-state" role="alert">
              <AlertIcon size={22} style={{ color: "var(--status-danger-text)" }} />
              <h3 className="empty-title">Gagal memuat program kerja</h3>
              <p className="empty-desc">{activitiesError}</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 8 }}
                onClick={() => void reloadActivities()}
              >
                <RefreshIcon size={14} />
                <span>Muat Ulang</span>
              </button>
            </div>
          ) : runtimeMode === "production_auth" && activitiesLoading && displayedActivities.length === 0 ? (
            <div className="skeleton-list" role="status" aria-live="polite" aria-label="Memuat daftar program kerja">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="skeleton-row">
                  <div className="skeleton-line lg w-60" />
                  <div className="skeleton-line w-80" />
                  <div className="skeleton-line w-40" />
                </div>
              ))}
            </div>
          ) : displayedActivities.length === 0 ? (
            <div className="empty-state">
              <CalendarIcon size={24} style={{ color: "var(--ink-muted)" }} />
              <h3 className="empty-title">Belum ada program kerja tercatat</h3>
              <p className="empty-desc">
                {canCreateActivity
                  ? "Buat kegiatan pertama untuk mulai mengelola program kerja pada ruang kerja ini."
                  : "Belum ada program kerja pada ruang kerja ini. Hubungi admin ruang kerja untuk menambahkan kegiatan."}
              </p>
              {canCreateActivity ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ marginTop: 6 }}
                  onClick={() => setCreateOpen(true)}
                >
                  <PlusIcon size={14} />
                  <span>Buat Kegiatan Pertama</span>
                </button>
              ) : null}
            </div>
          ) : (
            <div className="activity-list">
              <div className="activity-row-header" aria-hidden="true">
                <span>Kegiatan &amp; Kepanitiaan</span>
                <span>Jadwal</span>
                <span>Event Health</span>
                <span style={{ textAlign: "right" }}>Aksi</span>
              </div>
              {displayedActivities.map((activity) => {
                const prodMeta =
                  runtimeMode === "production_auth"
                    ? getProductionActivityMeta(activity.id)
                    : null;
                const health =
                  runtimeMode === "production_auth"
                    ? toEventHealthSummary(
                        prodMeta?.health,
                        Boolean(prodMeta?.isArchived) ||
                          activity.status === "archived"
                      )
                    : calculateActivityHealth(activity, referenceDate);
                const divisionCount =
                  runtimeMode === "production_auth"
                    ? (prodMeta?.divisionCount ?? 0)
                    : activity.divisions.length;
                return (
                  <div key={activity.id} className="activity-row">
                    <div className="activity-main">
                      <div className="activity-title-line">
                        <Link href={resolveHref(`/kegiatan/${activity.id}`)} className="activity-link">
                          {activity.title}
                        </Link>
                        <ActivityStatusBadge status={activity.status} />
                      </div>
                      <div className="activity-meta-line">
                        <span>Ketua: {activity.chairName}</span>
                        <span className="tabular-nums">
                          {divisionCount} divisi
                        </span>
                        {activity.period ? <span>Periode {activity.period}</span> : null}
                      </div>
                    </div>

                    <div className="date-col">
                      <span>{formatDateRange(activity.startDate, activity.endDate)}</span>
                      <span className="date-sub">
                        {activity.location || "Lokasi belum ditentukan"}
                      </span>
                    </div>

                    <EventHealthProgress health={health} />

                    <div className="row-actions">
                      <Link
                        href={resolveHref(`/kegiatan/${activity.id}`)}
                        className="btn btn-secondary btn-sm"
                      >
                        Detail
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="stack-col">
          <section className="panel" aria-labelledby="deadlines-heading">
            <div className="panel-header">
              <div>
                <h2 id="deadlines-heading" className="panel-title">
                  Tenggat Tugas Mendatang
                </h2>
                <p className="panel-subtitle">
                  Tugas belum selesai diurutkan dari tenggat paling dekat.
                </p>
              </div>
            </div>

            {runtimeMode === "production_auth" && deadlinesError ? (
              <div className="empty-state" role="alert">
                <AlertIcon size={20} style={{ color: "var(--status-danger-text)" }} />
                <h3 className="empty-title">Gagal memuat tenggat tugas</h3>
                <p className="empty-desc">{deadlinesError}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: 6 }}
                  onClick={() => setDeadlinesReloadKey((k) => k + 1)}
                >
                  <RefreshIcon size={14} />
                  <span>Muat Ulang</span>
                </button>
              </div>
            ) : runtimeMode === "production_auth" && deadlinesLoading && !prodDeadlinesOverview ? (
              <div className="skeleton-list" role="status" aria-live="polite" aria-label="Memuat tenggat tugas">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="skeleton-row">
                    <div className="skeleton-line w-80" />
                    <div className="skeleton-line w-40" />
                  </div>
                ))}
              </div>
            ) : deadlines.length === 0 ? (
              <div className="empty-state">
                <h3 className="empty-title">Tidak ada tenggat tugas aktif</h3>
                <p className="empty-desc">
                  Seluruh tugas pada kegiatan aktif sudah selesai atau belum ada tugas yang ditambahkan.
                </p>
              </div>
            ) : (
              <div>
                {deadlines.map((item) => (
                  <Link
                    key={`${item.activityId}-${item.taskId}`}
                    href={resolveHref(
                      item.isOverdue
                        ? `/kegiatan/${item.activityId}?urgency=overdue`
                        : `/kegiatan/${item.activityId}`
                    )}
                    className="deadline-item"
                  >
                    <div className="deadline-body">
                      <span className="deadline-title">{item.taskTitle}</span>
                      <span className="deadline-meta">
                        {item.activityTitle} · {item.divisionName} · {item.assigneeName}
                      </span>
                    </div>
                    <div className="deadline-right">
                      <span
                        className={`badge ${item.isOverdue ? "badge-warn" : "badge-archive"}`}
                      >
                        {formatRelativeDueLabel(item.daysDelta)}
                      </span>
                      <span className="deadline-date">
                        {formatIndonesianDate(item.dueDate)}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
            <div className="panel-footer" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <Link
                href={resolveHref("/tugas-saya")}
                className="btn btn-secondary btn-sm"
              >
                <span>Tugas Saya</span>
                <ArrowRightIcon size={13} />
              </Link>
              <Link
                href={resolveHref("/beban-kerja")}
                className="btn btn-secondary btn-sm"
              >
                <span>Pantauan Beban</span>
                <ArrowRightIcon size={13} />
              </Link>
            </div>
          </section>

          <section className="panel" aria-labelledby="summary-heading">
            <div className="panel-header">
              <div>
                <h2 id="summary-heading" className="panel-title">
                  Ringkasan Status Program
                </h2>
                <p className="panel-subtitle">
                  Distribusi seluruh kegiatan pada ruang kerja ini.
                </p>
              </div>
            </div>
            <div>
              {[
                {
                  label: "Kegiatan Aktif",
                  count: metrics.activeActivitiesCount,
                  status: "active",
                  badgeClass: "badge-ok",
                },
                {
                  label: "Direncanakan",
                  count: metrics.plannedActivitiesCount,
                  status: "planned",
                  badgeClass: "badge-info",
                },
                {
                  label: "Selesai",
                  count: metrics.completedActivitiesCount,
                  status: "completed",
                  badgeClass: "badge-completed",
                },
                {
                  label: "Diarsipkan (Hanya Baca)",
                  count: metrics.archivedActivitiesCount,
                  status: "archived",
                  badgeClass: "badge-archive",
                },
              ].map((row) => (
                <Link
                  key={row.status}
                  href={resolveHref(`/kegiatan?status=${row.status}`)}
                  className="deadline-item"
                  style={{ alignItems: "center" }}
                >
                  <span style={{ fontSize: "0.875rem", fontWeight: 550 }}>
                    {row.label}
                  </span>
                  <span className={`badge ${row.badgeClass} tabular-nums`}>
                    {row.count} kegiatan
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>

      <ActivityFormModal
        isOpen={createOpen && canCreateActivity}
        mode="create"
        runtimeMode={runtimeMode}
        defaultPeriod={data.organization.activePeriod}
        defaultStartDate={addDaysToIso(referenceDate, 7)}
        defaultEndDate={addDaysToIso(referenceDate, 21)}
        onClose={() => setCreateOpen(false)}
        onCreate={createActivity}
        onUpdate={updateActivity}
      />
    </AppShell>
  );
}
