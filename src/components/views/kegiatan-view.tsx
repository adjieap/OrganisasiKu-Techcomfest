"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  ActivityFormModal,
  ArchiveActivityDialog,
  DeleteActivityDialog,
} from "@/components/activity-modal";
import { AppShell } from "@/components/app-shell";
import { useDemoWorkspace } from "@/components/demo-provider";
import {
  AlertIcon,
  EditIcon,
  LockIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/icons";
import {
  ActivityStatusBadge,
  EventHealthProgress,
} from "@/components/status-badges";
import { toEventHealthSummary } from "@/lib/api/tasks";
import {
  addDaysToIso,
  calculateActivityHealth,
  formatDateRange,
  type DemoActivity,
  type DemoActivityStatus,
} from "@/lib/demo";

type StatusFilter = "all" | DemoActivityStatus;

function isValidStatusFilter(value: string | null): value is StatusFilter {
  return (
    value === "all" ||
    value === "active" ||
    value === "planned" ||
    value === "completed" ||
    value === "archived"
  );
}

function KegiatanContent() {
  const searchParams = useSearchParams();
  const initialParam = searchParams.get("status");
  const initialFilter: StatusFilter = isValidStatusFilter(initialParam)
    ? initialParam
    : "all";

  const {
    runtimeMode,
    resolveHref,
    data,
    activitiesLoading,
    activitiesError,
    reloadActivities,
    canCreateActivity,
    getProductionActivityMeta,
    referenceDate,
    createActivity,
    updateActivity,
    archiveActivity,
    deleteActivity,
  } = useDemoWorkspace();

  const [searchQuery, setSearchQuery] = useState(
    () => searchParams.get("q") ?? ""
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialFilter);
  const [periodFilter, setPeriodFilter] = useState<string>(
    () => searchParams.get("period") ?? "all"
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (statusFilter === "all") url.searchParams.delete("status");
    else url.searchParams.set("status", statusFilter);

    if (periodFilter === "all") url.searchParams.delete("period");
    else url.searchParams.set("period", periodFilter);

    const trimmed = searchQuery.trim();
    if (!trimmed) url.searchParams.delete("q");
    else url.searchParams.set("q", trimmed);

    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, [statusFilter, periodFilter, searchQuery]);

  const [formModalState, setFormModalState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    activity: DemoActivity | null;
  }>({ open: false, mode: "create", activity: null });

  const [archiveTarget, setArchiveTarget] = useState<DemoActivity | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DemoActivity | null>(null);

  const periods = useMemo(() => {
    const unique = new Set(data.activities.map((a) => a.period).filter(Boolean));
    return Array.from(unique).sort().reverse();
  }, [data.activities]);

  const counts = useMemo(() => {
    const map: Record<StatusFilter, number> = {
      all: data.activities.length,
      active: 0,
      planned: 0,
      completed: 0,
      archived: 0,
    };
    for (const item of data.activities) {
      map[item.status] += 1;
    }
    return map;
  }, [data.activities]);

  const filteredActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.activities.filter((activity) => {
      if (statusFilter !== "all" && activity.status !== statusFilter) {
        return false;
      }
      if (periodFilter !== "all" && activity.period !== periodFilter) {
        return false;
      }
      if (!q) return true;
      return (
        activity.title.toLowerCase().includes(q) ||
        activity.chairName.toLowerCase().includes(q) ||
        activity.location.toLowerCase().includes(q) ||
        activity.period.toLowerCase().includes(q) ||
        activity.description.toLowerCase().includes(q)
      );
    });
  }, [data.activities, searchQuery, statusFilter, periodFilter]);

  const filterTabs: Array<{ value: StatusFilter; label: string }> = [
    { value: "all", label: "Semua" },
    { value: "active", label: "Aktif" },
    { value: "planned", label: "Direncanakan" },
    { value: "completed", label: "Selesai" },
    { value: "archived", label: "Diarsipkan" },
  ];

  return (
    <AppShell
      title="Program Kerja & Kegiatan"
      subtitle={`Kelola kegiatan, jadwal pelaksanaan, dan Event Health · ${data.organization.shortName}`}
      actions={
        canCreateActivity ? (
          <button
            type="button"
            className="btn btn-sand"
            onClick={() =>
              setFormModalState({ open: true, mode: "create", activity: null })
            }
          >
            <PlusIcon size={15} />
            <span>Buat Kegiatan</span>
          </button>
        ) : undefined
      }
    >
      <section className="panel" aria-label="Pencarian dan filter kegiatan">
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="toolbar">
            <div className="search-box">
              <span className="search-icon">
                <SearchIcon size={15} />
              </span>
              <label htmlFor="search-activities" className="sr-only">
                Cari kegiatan
              </label>
              <input
                id="search-activities"
                type="search"
                className="input search-input"
                placeholder="Cari kegiatan, ketua, atau lokasi..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <label
                htmlFor="period-filter"
                style={{ fontSize: "0.8125rem", color: "var(--ink-secondary)", whiteSpace: "nowrap" }}
              >
                Periode
              </label>
              <select
                id="period-filter"
                className="select"
                style={{ width: "auto", minWidth: 130 }}
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value)}
              >
                <option value="all">Semua Periode</option>
                {periods.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="filter-tabs" role="group" aria-label="Filter status kegiatan">
            {filterTabs.map((tab) => {
              const isSelected = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={isSelected}
                  className={`filter-tab ${isSelected ? "active" : ""}`}
                  onClick={() => setStatusFilter(tab.value)}
                >
                  <span>{tab.label}</span>
                  <span className="filter-tab-count">{counts[tab.value]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="panel" aria-label="Daftar program kerja dan kegiatan">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Daftar Kegiatan{" "}
              <span
                className="tabular-nums"
                style={{ color: "var(--ink-muted)", fontWeight: 500 }}
              >
                ({filteredActivities.length})
              </span>
            </h2>
            <p className="panel-subtitle">
              Klik nama kegiatan untuk membuka rincian divisi, daftar tugas, dan tautan dokumen.
            </p>
          </div>
        </div>

        {runtimeMode === "production_auth" && activitiesError ? (
          <div className="empty-state" role="alert">
            <AlertIcon size={22} style={{ color: "var(--status-danger-text)" }} />
            <h3 className="empty-title">Gagal memuat daftar kegiatan</h3>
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
        ) : runtimeMode === "production_auth" && activitiesLoading && data.activities.length === 0 ? (
          <div className="skeleton-list" role="status" aria-live="polite" aria-label="Memuat daftar kegiatan">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="skeleton-row">
                <div className="skeleton-line lg w-60" />
                <div className="skeleton-line w-80" />
                <div className="skeleton-line w-40" />
              </div>
            ))}
          </div>
        ) : filteredActivities.length === 0 ? (
          <div className="empty-state">
            <h3 className="empty-title">
              {data.activities.length === 0
                ? "Belum ada kegiatan pada ruang kerja ini"
                : "Tidak ada kegiatan yang sesuai filter"}
            </h3>
            <p className="empty-desc">
              {data.activities.length === 0
                ? canCreateActivity
                  ? "Buat kegiatan pertama untuk mulai mengelola program kerja ruang kerja ini."
                  : "Anda memiliki akses baca pada ruang kerja ini. Hubungi admin ruang kerja untuk menambahkan kegiatan."
                : "Ubah kata kunci pencarian atau pilih tab status lain."}
            </p>
            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", justifyContent: "center" }}>
              {(searchQuery || statusFilter !== "all" || periodFilter !== "all") ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                    setPeriodFilter("all");
                  }}
                >
                  Atur Ulang Filter
                </button>
              ) : null}
              {canCreateActivity ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() =>
                    setFormModalState({ open: true, mode: "create", activity: null })
                  }
                >
                  <PlusIcon size={14} />
                  <span>Buat Kegiatan</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="activity-list">
            <div className="activity-row-header manage" aria-hidden="true">
              <span>Kegiatan &amp; Penanggung Jawab</span>
              <span>Tanggal &amp; Lokasi</span>
              <span>Progres &amp; Event Health</span>
              <span style={{ textAlign: "right" }}>Aksi</span>
            </div>

            {filteredActivities.map((activity) => {
              const prodMeta = getProductionActivityMeta(activity.id);
              const isArchived =
                runtimeMode === "production_auth"
                  ? (prodMeta?.isArchived ?? activity.status === "archived")
                  : activity.status === "archived";
              const health =
                runtimeMode === "production_auth"
                  ? toEventHealthSummary(prodMeta?.health, isArchived)
                  : calculateActivityHealth(activity, referenceDate);
              const canEdit =
                runtimeMode === "production_auth"
                  ? Boolean(prodMeta?.canEdit) && !isArchived
                  : canCreateActivity && !isArchived;
              const canArchive =
                runtimeMode === "production_auth"
                  ? Boolean(prodMeta?.canArchive) && !isArchived
                  : false;

              return (
                <div key={activity.id} className="activity-row manage">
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
                        {runtimeMode === "production_auth"
                          ? (prodMeta?.divisionCount ?? 0)
                          : activity.divisions.length}{" "}
                        divisi
                      </span>
                      <span className="tabular-nums">
                        {runtimeMode === "production_auth"
                          ? (prodMeta?.documentCount ?? 0)
                          : activity.documents.length}{" "}
                        dokumen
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

                    {isArchived ? (
                      <span
                        className="badge badge-archive"
                        title="Kegiatan diarsipkan bersifat hanya baca"
                        style={{ padding: "5px 8px" }}
                      >
                        <LockIcon size={13} />
                        <span>Terkunci</span>
                      </span>
                    ) : runtimeMode === "production_auth" ? (
                      <>
                        {canEdit ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              setFormModalState({
                                open: true,
                                mode: "edit",
                                activity,
                              })
                            }
                            aria-label={`Ubah ${activity.title}`}
                            title="Ubah kegiatan"
                          >
                            <EditIcon size={14} />
                            <span>Ubah</span>
                          </button>
                        ) : null}
                        {canArchive ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setArchiveTarget(activity)}
                            aria-label={`Arsipkan ${activity.title}`}
                            title="Arsipkan kegiatan (permanen)"
                          >
                            <LockIcon size={14} />
                            <span>Arsipkan</span>
                          </button>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            setFormModalState({
                              open: true,
                              mode: "edit",
                              activity,
                            })
                          }
                          aria-label={`Ubah ${activity.title}`}
                          title="Ubah kegiatan"
                        >
                          <EditIcon size={14} />
                          <span>Ubah</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => setDeleteTarget(activity)}
                          aria-label={`Hapus ${activity.title}`}
                          title="Hapus kegiatan"
                        >
                          <TrashIcon size={14} />
                          <span>Hapus</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ActivityFormModal
        isOpen={formModalState.open}
        mode={formModalState.mode}
        runtimeMode={runtimeMode}
        initialActivity={formModalState.activity}
        defaultPeriod={data.organization.activePeriod}
        defaultStartDate={addDaysToIso(referenceDate, 7)}
        defaultEndDate={addDaysToIso(referenceDate, 21)}
        onClose={() =>
          setFormModalState({ open: false, mode: "create", activity: null })
        }
        onCreate={createActivity}
        onUpdate={updateActivity}
      />

      {runtimeMode === "production_auth" ? (
        <ArchiveActivityDialog
          activity={
            archiveTarget
              ? (() => {
                  const meta = getProductionActivityMeta(archiveTarget.id);
                  const incomplete = meta?.health
                    ? Math.max(
                        0,
                        meta.health.totalNonCancelledTasks -
                          meta.health.completedTasks
                      )
                    : 0;
                  return {
                    id: archiveTarget.id,
                    title: archiveTarget.title,
                    incompleteTasksCount: incomplete,
                    overdueTasksCount: meta?.health?.overdueTasks ?? 0,
                  };
                })()
              : null
          }
          onCancel={() => setArchiveTarget(null)}
          onConfirm={archiveActivity}
        />
      ) : (
        <DeleteActivityDialog
          activity={deleteTarget}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={deleteActivity}
        />
      )}
    </AppShell>
  );
}

export default function KegiatanPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Program Kerja & Kegiatan">
          <div className="panel">
            <div className="panel-body">Memuat daftar kegiatan...</div>
          </div>
        </AppShell>
      }
    >
      <KegiatanContent />
    </Suspense>
  );
}
