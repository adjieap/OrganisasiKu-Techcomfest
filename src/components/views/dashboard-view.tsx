"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ActivityFormModal } from "@/components/activity-modal";
import { AppShell } from "@/components/app-shell";
import { useDemoWorkspace } from "@/components/demo-provider";
import { ArrowRightIcon, CalendarIcon, PlusIcon } from "@/components/icons";
import {
  ActivityStatusBadge,
  EventHealthProgress,
} from "@/components/status-badges";
import {
  addDaysToIso,
  calculateActivityHealth,
  calculateDashboardMetrics,
  deriveUpcomingDeadlines,
  formatDateRange,
  formatIndonesianDate,
  formatRelativeDueLabel,
} from "@/lib/demo";

export default function DashboardPage() {
  const {
    data,
    referenceDate,
    createActivity,
    updateActivity,
  } = useDemoWorkspace();
  const [createOpen, setCreateOpen] = useState(false);

  const metrics = useMemo(
    () => calculateDashboardMetrics(data, referenceDate),
    [data, referenceDate],
  );

  const deadlines = useMemo(
    () => deriveUpcomingDeadlines(data.activities, referenceDate, 6),
    [data.activities, referenceDate],
  );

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
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setCreateOpen(true)}
        >
          <PlusIcon size={15} />
          <span>Buat Kegiatan</span>
        </button>
      }
    >
      <section className="kpi-strip" aria-label="Ringkasan statistik organisasi">
        <div className="kpi-cell">
          <span className="kpi-label">Total Anggota</span>
          <div className="kpi-value-row">
            <span className="kpi-value">{metrics.totalMembers}</span>
          </div>
          <span className="kpi-meta">
            {metrics.internalMembers} internal · {metrics.externalMembers} panitia eksternal
          </span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Kegiatan Aktif</span>
          <div className="kpi-value-row">
            <span className="kpi-value">{metrics.activeActivitiesCount}</span>
            {metrics.activitiesNeedingAttention > 0 ? (
              <span className="badge badge-warn">
                {metrics.activitiesNeedingAttention} perlu perhatian
              </span>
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
              <h2 id="active-programs-heading" className="panel-title">
                Program Kerja &amp; Kegiatan Berjalan
              </h2>
              <p className="panel-subtitle">
                Progres dihitung deterministik dari total tugas non-dibatalkan per kegiatan.
              </p>
            </div>
            <Link href="/kegiatan" className="btn btn-secondary btn-sm">
              <span>Lihat Semua</span>
              <ArrowRightIcon size={14} />
            </Link>
          </div>

          {displayedActivities.length === 0 ? (
            <div className="empty-state">
              <CalendarIcon size={24} style={{ color: "var(--ink-muted)" }} />
              <h3 className="empty-title">Belum ada program kerja tercatat</h3>
              <p className="empty-desc">
                Buat kegiatan pertama untuk mengatur divisi kepanitiaan, daftar tugas, dan tautan dokumen.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ marginTop: 6 }}
                onClick={() => setCreateOpen(true)}
              >
                <PlusIcon size={14} />
                <span>Buat Kegiatan Pertama</span>
              </button>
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
                const health = calculateActivityHealth(activity, referenceDate);
                return (
                  <div key={activity.id} className="activity-row">
                    <div className="activity-main">
                      <div className="activity-title-line">
                        <Link href={`/kegiatan/${activity.id}`} className="activity-link">
                          {activity.title}
                        </Link>
                        <ActivityStatusBadge status={activity.status} />
                      </div>
                      <div className="activity-meta-line">
                        <span>Ketua: {activity.chairName}</span>
                        <span className="tabular-nums">
                          {activity.divisions.length} divisi
                        </span>
                        <span>Periode {activity.period}</span>
                      </div>
                    </div>

                    <div className="date-col">
                      <span>{formatDateRange(activity.startDate, activity.endDate)}</span>
                      <span className="date-sub">{activity.location}</span>
                    </div>

                    <EventHealthProgress health={health} />

                    <div className="row-actions">
                      <Link
                        href={`/kegiatan/${activity.id}`}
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

            {deadlines.length === 0 ? (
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
                    href={`/kegiatan/${item.activityId}`}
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
                  badgeClass: "badge-ok",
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
                  href={`/kegiatan?status=${row.status}`}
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
        isOpen={createOpen}
        mode="create"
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
