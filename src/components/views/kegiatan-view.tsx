"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import {
  ActivityFormModal,
  DeleteActivityDialog,
} from "@/components/activity-modal";
import { AppShell } from "@/components/app-shell";
import { useDemoWorkspace } from "@/components/demo-provider";
import {
  EditIcon,
  LockIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/icons";
import {
  ActivityStatusBadge,
  EventHealthProgress,
} from "@/components/status-badges";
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
    data,
    referenceDate,
    createActivity,
    updateActivity,
    deleteActivity,
  } = useDemoWorkspace();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialFilter);
  const [periodFilter, setPeriodFilter] = useState<string>("all");

  const [formModalState, setFormModalState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    activity: DemoActivity | null;
  }>({ open: false, mode: "create", activity: null });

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
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            setFormModalState({ open: true, mode: "create", activity: null })
          }
        >
          <PlusIcon size={15} />
          <span>Buat Kegiatan</span>
        </button>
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
                placeholder="Cari nama kegiatan, ketua panitia, atau lokasi..."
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

          <div className="filter-tabs" role="tablist" aria-label="Filter status kegiatan">
            {filterTabs.map((tab) => {
              const isSelected = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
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

        {filteredActivities.length === 0 ? (
          <div className="empty-state">
            <h3 className="empty-title">Tidak ada kegiatan yang sesuai filter</h3>
            <p className="empty-desc">
              Ubah kata kunci pencarian, pilih tab status lain, atau buat kegiatan baru untuk ruang kerja ini.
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
              const health = calculateActivityHealth(activity, referenceDate);
              const isArchived = activity.status === "archived";

              return (
                <div key={activity.id} className="activity-row manage">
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
                      <span className="tabular-nums">
                        {activity.documents.length} dokumen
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

                    {isArchived ? (
                      <span
                        className="badge badge-archive"
                        title="Kegiatan diarsipkan bersifat hanya baca"
                        style={{ padding: "5px 8px" }}
                      >
                        <LockIcon size={13} />
                        <span>Terkunci</span>
                      </span>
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

      <DeleteActivityDialog
        activity={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={deleteActivity}
      />
    </AppShell>
  );
}

export default function KegiatanPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Program Kerja & Kegiatan">
          <div className="panel">
            <div className="panel-body">Memuat daftar kegiatan demo...</div>
          </div>
        </AppShell>
      }
    >
      <KegiatanContent />
    </Suspense>
  );
}
