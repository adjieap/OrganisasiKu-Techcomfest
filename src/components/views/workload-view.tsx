"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import {
  DOMAIN_ROLE_LABELS,
  useDemoWorkspace,
} from "@/components/demo-provider";
import {
  AlertIcon,
  ArrowRightIcon,
  BarChartIcon,
  EditIcon,
  LockIcon,
  RefreshIcon,
} from "@/components/icons";
import { apiGetWorkspaceWorkload, apiUpdateActivityTask } from "@/lib/api/tasks";
import { ClientApiError } from "@/lib/auth/client";
import {
  diffIsoDays,
  formatIndonesianDate,
  formatRelativeDueLabel,
} from "@/lib/demo";
import {
  computeWorkspaceWorkloadOverview,
  type RawTaskForWorkload,
  type WorkloadHeuristicLevel,
  type WorkloadTaskItemDTO,
  type WorkspaceWorkloadOverviewDTO,
} from "@/types/workload";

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

export default function WorkloadView() {
  const {
    runtimeMode,
    resolveHref,
    activeWorkspace,
    canCreateActivity,
    data,
    referenceDate,
    updateTask,
    reloadActivities,
    showNotice,
  } = useDemoWorkspace();

  const isProduction = runtimeMode === "production_auth";
  const activeWorkspaceId = isProduction ? (activeWorkspace?.id ?? null) : null;

  const [activityFilter, setActivityFilter] = useState<string>("all");
  const [divisionFilter, setDivisionFilter] = useState<string>("all");
  const [levelFilter, setLevelFilter] = useState<"all" | WorkloadHeuristicLevel>(
    "all"
  );

  const [prodOverview, setProdOverview] =
    useState<WorkspaceWorkloadOverviewDTO | null>(null);
  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Admin task redistribution inline editor
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editAssignee, setEditAssignee] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const reloadWorkload = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!activeWorkspaceId) return;
    const controller = new AbortController();
    let active = true;

    async function fetchWorkload() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const fetched = await apiGetWorkspaceWorkload(
          activeWorkspaceId!,
          {
            activityId: activityFilter !== "all" ? activityFilter : undefined,
            divisionId: divisionFilter !== "all" ? divisionFilter : undefined,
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
            : "Gagal memuat ringkasan pantauan beban kerja."
        );
      } finally {
        if (active && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchWorkload();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeWorkspaceId, activityFilter, divisionFilter, reloadNonce]);

  const demoOverview = useMemo<WorkspaceWorkloadOverviewDTO | null>(() => {
    if (isProduction) return null;
    const nonArchived = data.activities.filter((a) => a.status !== "archived");
    const activities = nonArchived.map((a) => ({ id: a.id, title: a.title }));
    const divisions = nonArchived.flatMap((a) =>
      a.divisions.map((d) => ({ id: d.id, activityId: a.id, name: d.name }))
    );
    const divisionNameMap = new Map(divisions.map((d) => [d.id, d.name]));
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

    return computeWorkspaceWorkloadOverview({
      tasks,
      activities,
      divisions,
      referenceDate,
      canRedistribute: canCreateActivity,
      activityIdFilter: activityFilter !== "all" ? activityFilter : null,
      divisionIdFilter: divisionFilter !== "all" ? divisionFilter : null,
    });
  }, [
    isProduction,
    data.activities,
    referenceDate,
    canCreateActivity,
    activityFilter,
    divisionFilter,
  ]);

  const overview = isProduction
    ? loadedWorkspaceId === activeWorkspaceId
      ? prodOverview
      : null
    : demoOverview;

  const availableDivisions = useMemo(() => {
    if (!overview) return [];
    if (activityFilter === "all") return overview.divisions;
    return overview.divisions.filter((d) => d.activityId === activityFilter);
  }, [overview, activityFilter]);

  const suggestedAssignees = useMemo(() => {
    const names = new Set<string>();
    for (const m of data.members) names.add(m.name);
    for (const a of overview?.assignees ?? []) {
      if (a.assigneeName && a.assigneeName !== "Belum Ditentukan") {
        names.add(a.assigneeName);
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, "id-ID"));
  }, [data.members, overview]);

  const filteredAssignees = useMemo(() => {
    if (!overview) return [];
    if (levelFilter === "all") return overview.assignees;
    return overview.assignees.filter((a) => a.loadLevel === levelFilter);
  }, [overview, levelFilter]);

  const levelCounts = useMemo(() => {
    const counts: Record<"all" | WorkloadHeuristicLevel, number> = {
      all: overview?.assignees.length ?? 0,
      padat: 0,
      terukur: 0,
      ringan: 0,
    };
    for (const a of overview?.assignees ?? []) {
      counts[a.loadLevel] += 1;
    }
    return counts;
  }, [overview]);

  const effectiveRefDate = overview?.referenceDate ?? referenceDate;
  const activeRoleLabel = activeWorkspace
    ? DOMAIN_ROLE_LABELS[activeWorkspace.role]
    : "Anggota";

  const handleOpenRedistribute = (task: WorkloadTaskItemDTO) => {
    if (editingTaskId === task.id) {
      setEditingTaskId(null);
      setEditError(null);
      return;
    }
    setEditingTaskId(task.id);
    setEditAssignee(task.assigneeName);
    setEditDueDate(task.dueDate);
    setEditError(null);
  };

  const handleSaveRedistribution = async (
    event: FormEvent,
    task: WorkloadTaskItemDTO
  ) => {
    event.preventDefault();
    if (editSubmitting) return;
    const trimmedAssignee = editAssignee.trim();
    if (trimmedAssignee.length < 2) {
      setEditError("Nama penanggung jawab (PIC) minimal 2 karakter.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editDueDate)) {
      setEditError("Format tanggal tenggat tidak valid.");
      return;
    }

    if (!isProduction) {
      updateTask(task.activityId, task.id, {
        assigneeName: trimmedAssignee,
        dueDate: editDueDate,
      });
      setEditingTaskId(null);
      setEditError(null);
      return;
    }

    if (!activeWorkspace) return;
    setEditSubmitting(true);
    setEditError(null);
    try {
      await apiUpdateActivityTask(activeWorkspace.id, task.activityId, task.id, {
        assigneeName: trimmedAssignee,
        dueDate: editDueDate,
      });
      setEditingTaskId(null);
      showNotice(
        `Tugas "${task.title}" berhasil diredistribusi ke ${trimmedAssignee}.`
      );
      reloadWorkload();
      await reloadActivities();
    } catch (error) {
      setEditError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal menyimpan redistribusi tugas."
      );
    } finally {
      setEditSubmitting(false);
    }
  };

  const hasActiveFilter =
    activityFilter !== "all" ||
    divisionFilter !== "all" ||
    levelFilter !== "all";

  return (
    <AppShell
      title="Pantauan Beban Kerja"
      subtitle={
        activeWorkspace
          ? `${activeWorkspace.name} · Distribusi tugas aktif & tenggat 7 hari ke depan`
          : "Distribusi tugas aktif per penanggung jawab"
      }
      actions={
        <Link href={resolveHref("/tugas-saya")} className="btn btn-secondary btn-sm">
          <span>Tugas Saya</span>
          <ArrowRightIcon size={14} />
        </Link>
      }
    >
      <datalist id="workload-assignee-suggestions">
        {suggestedAssignees.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <div className="info-callout" role="note">
        <BarChartIcon
          size={16}
          style={{ flexShrink: 0, marginTop: 2, color: "var(--accent-forest)" }}
        />
        <span>
          <strong>Indikator Heuristik Operasional:</strong> klasifikasi{" "}
          <em>Beban Padat</em>, <em>Terukur</em>, dan <em>Ringan</em> dihitung
          otomatis dari jumlah tugas aktif, tenggat 7 hari ke depan, dan tugas
          terlambat untuk membantu pembagian kerja lebih adil —{" "}
          <strong>bukan diagnosis stres atau kesehatan mental</strong>.
        </span>
      </div>

      {overview && !overview.canRedistribute ? (
        <div className="detail-banner" role="note">
          <LockIcon size={16} style={{ flexShrink: 0 }} />
          <span>
            Anda membuka Pantauan Beban dengan peran{" "}
            <strong>{activeRoleLabel}</strong> (hanya baca). Redistribusi PIC
            atau penyesuaian tenggat dapat dilakukan oleh admin ruang kerja.
          </span>
        </div>
      ) : null}

      <section className="kpi-strip" aria-label="Ringkasan beban kerja organisasi">
        <div className="kpi-cell">
          <span className="kpi-label">Total Tugas Aktif</span>
          <div className="kpi-value-row">
            <span className="kpi-value">
              {overview ? overview.totalActiveTasks : "—"}
            </span>
          </div>
          <span className="kpi-meta">Belum mulai &amp; sedang berjalan</span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Tenggat ≤ 7 Hari</span>
          <div className="kpi-value-row">
            <span className="kpi-value">
              {overview ? overview.totalDueWithin7Days : "—"}
            </span>
          </div>
          <span className="kpi-meta">
            {overview
              ? `Hingga ${formatIndonesianDate(overview.windowEndDate)}`
              : "Jendela 7 hari ke depan"}
          </span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Tugas Terlambat</span>
          <div className="kpi-value-row">
            <span className="kpi-value">
              {overview ? overview.totalOverdueTasks : "—"}
            </span>
            {overview && overview.totalOverdueTasks > 0 ? (
              <span className="badge badge-warn">Perlu koordinasi</span>
            ) : (
              <span className="badge badge-ok">Terkendali</span>
            )}
          </div>
          <span className="kpi-meta">Melewati tanggal tenggat</span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">PIC Beban Padat</span>
          <div className="kpi-value-row">
            <span className="kpi-value">
              {overview ? overview.overloadedCount : "—"}
            </span>
          </div>
          <span className="kpi-meta">
            ≥1 terlambat, ≥5 aktif, atau ≥3 tenggat ≤7 hari
          </span>
        </div>
      </section>

      <section className="panel" aria-label="Filter pantauan beban kerja">
        <div
          className="panel-body"
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
        >
          <div className="toolbar-row">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                flex: 1,
              }}
            >
              <label
                htmlFor="workload-activity-filter"
                style={{ fontSize: "0.8125rem", color: "var(--ink-secondary)" }}
              >
                Kegiatan
              </label>
              <select
                id="workload-activity-filter"
                className="select"
                style={{ width: "auto", minWidth: 200 }}
                value={activityFilter}
                onChange={(e) => {
                  setActivityFilter(e.target.value);
                  setDivisionFilter("all");
                }}
              >
                <option value="all">Semua Kegiatan Aktif</option>
                {(overview?.activities ?? []).map((act) => (
                  <option key={act.id} value={act.id}>
                    {act.title}
                  </option>
                ))}
              </select>

              <label
                htmlFor="workload-division-filter"
                style={{
                  fontSize: "0.8125rem",
                  color: "var(--ink-secondary)",
                  marginLeft: 4,
                }}
              >
                Divisi
              </label>
              <select
                id="workload-division-filter"
                className="select"
                style={{ width: "auto", minWidth: 175 }}
                value={divisionFilter}
                onChange={(e) => setDivisionFilter(e.target.value)}
              >
                <option value="all">Semua Divisi</option>
                {availableDivisions.map((div) => (
                  <option key={div.id} value={div.id}>
                    {div.name}
                  </option>
                ))}
              </select>
            </div>

            {isProduction ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={reloadWorkload}
                disabled={loading}
              >
                <RefreshIcon size={14} />
                <span>Muat Ulang</span>
              </button>
            ) : null}
          </div>

          <div
            className="filter-tabs"
            role="group"
            aria-label="Filter level beban heuristik"
          >
            {(
              [
                { id: "all", label: "Semua PIC" },
                { id: "padat", label: "Beban Padat" },
                { id: "terukur", label: "Beban Terukur" },
                { id: "ringan", label: "Beban Ringan" },
              ] as const
            ).map((tab) => {
              const active = levelFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  className={`filter-tab ${active ? "active" : ""}`}
                  onClick={() => setLevelFilter(tab.id)}
                >
                  <span>{tab.label}</span>
                  <span className="filter-tab-count">{levelCounts[tab.id]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {errorMessage ? (
        <section className="panel">
          <div className="empty-state" role="alert">
            <AlertIcon size={22} style={{ color: "var(--status-danger-text)" }} />
            <h2 className="empty-title">Gagal memuat pantauan beban kerja</h2>
            <p className="empty-desc">{errorMessage}</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginTop: 6 }}
              onClick={reloadWorkload}
            >
              Coba Lagi
            </button>
          </div>
        </section>
      ) : isProduction && loading && !overview ? (
        <section className="panel">
          <div
            className="skeleton-list"
            role="status"
            aria-live="polite"
            aria-label="Memuat pantauan beban kerja"
          >
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="skeleton-row">
                <div className="skeleton-line lg w-60" />
                <div className="skeleton-line w-80" />
              </div>
            ))}
          </div>
        </section>
      ) : filteredAssignees.length === 0 ? (
        <section className="panel">
          <div className="empty-state">
            <BarChartIcon size={24} style={{ color: "var(--ink-muted)" }} />
            <h2 className="empty-title">
              {hasActiveFilter
                ? "Tidak ada PIC pada filter ini"
                : "Belum ada distribusi tugas aktif"}
            </h2>
            <p className="empty-desc">
              {hasActiveFilter
                ? "Ubah pilihan kegiatan, divisi, atau kategori beban untuk melihat distribusi anggota lain."
                : "Tambahkan tugas dengan PIC dan tenggat pada kegiatan aktif untuk memantau beban kerja tim."}
            </p>
            {hasActiveFilter ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 8 }}
                onClick={() => {
                  setActivityFilter("all");
                  setDivisionFilter("all");
                  setLevelFilter("all");
                }}
              >
                Atur Ulang Filter
              </button>
            ) : null}
          </div>
        </section>
      ) : (
        <div className="workload-grid">
          {filteredAssignees.map((assignee) => {
            const activeTasks = assignee.tasks.filter(
              (t) => t.status !== "done" && t.status !== "cancelled"
            );
            return (
              <section
                key={assignee.assigneeKey}
                className="panel workload-card"
                aria-label={`Beban kerja ${assignee.assigneeName}`}
              >
                <div className="panel-header">
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <h2 className="panel-title">{assignee.assigneeName}</h2>
                      <span className={levelBadgeClass(assignee.loadLevel)}>
                        {assignee.loadLabel}
                      </span>
                    </div>
                    <div className="workload-metrics-row tabular-nums">
                      <span>
                        <strong>{assignee.activeTasksCount}</strong> aktif
                      </span>
                      <span>
                        <strong>{assignee.dueWithin7DaysCount}</strong> tenggat
                        ≤7 hari
                      </span>
                      <span
                        style={
                          assignee.overdueTasksCount > 0
                            ? {
                                color: "var(--status-warn-text)",
                                fontWeight: 600,
                              }
                            : undefined
                        }
                      >
                        <strong>{assignee.overdueTasksCount}</strong> terlambat
                      </span>
                      <span>
                        <strong>{assignee.completedTasksCount}</strong> selesai
                      </span>
                    </div>
                  </div>
                </div>

                {activeTasks.length === 0 ? (
                  <div
                    className="panel-body"
                    style={{
                      fontSize: "0.82rem",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    Tidak ada tugas aktif yang tertunda ({assignee.completedTasksCount}{" "}
                    tugas selesai pada periode filter ini).
                  </div>
                ) : (
                  <div>
                    {activeTasks.map((task) => {
                      const daysDelta = diffIsoDays(
                        task.dueDate,
                        effectiveRefDate
                      );
                      const isEditingThis = editingTaskId === task.id;
                      return (
                        <div key={task.id}>
                          <div className="task-row">
                            <div
                              style={{
                                minWidth: 0,
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                                flex: 1,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: "0.875rem",
                                  fontWeight: 550,
                                  color: "var(--ink-primary)",
                                }}
                              >
                                {task.title}
                              </span>
                              <div className="task-meta">
                                <Link
                                  href={resolveHref(
                                    `/kegiatan/${task.activityId}`
                                  )}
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

                            <div className="task-right">
                              {overview?.canRedistribute ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => handleOpenRedistribute(task)}
                                >
                                  <EditIcon size={13} />
                                  <span>
                                    {isEditingThis ? "Tutup" : "Redistribusi"}
                                  </span>
                                </button>
                              ) : (
                                <Link
                                  href={resolveHref(
                                    `/kegiatan/${task.activityId}`
                                  )}
                                  className="btn btn-secondary btn-sm"
                                >
                                  Detail
                                </Link>
                              )}
                            </div>
                          </div>

                          {isEditingThis && overview?.canRedistribute ? (
                            <form
                              className="inline-edit-box"
                              onSubmit={(e) =>
                                void handleSaveRedistribution(e, task)
                              }
                              noValidate
                            >
                              {editError ? (
                                <div
                                  className="inline-form-full field-error"
                                  role="alert"
                                >
                                  {editError}
                                </div>
                              ) : null}
                              <div className="field-group">
                                <label
                                  htmlFor={`redist-pic-${task.id}`}
                                  className="field-label"
                                >
                                  Pindahkan PIC ke
                                </label>
                                <input
                                  id={`redist-pic-${task.id}`}
                                  type="text"
                                  list="workload-assignee-suggestions"
                                  className="input"
                                  value={editAssignee}
                                  onChange={(e) =>
                                    setEditAssignee(e.target.value)
                                  }
                                  disabled={editSubmitting}
                                  required
                                />
                              </div>
                              <div className="field-group">
                                <label
                                  htmlFor={`redist-due-${task.id}`}
                                  className="field-label"
                                >
                                  Sesuaikan Tenggat
                                </label>
                                <input
                                  id={`redist-due-${task.id}`}
                                  type="date"
                                  className="input tabular-nums"
                                  value={editDueDate}
                                  onChange={(e) =>
                                    setEditDueDate(e.target.value)
                                  }
                                  disabled={editSubmitting}
                                  required
                                />
                              </div>
                              <div className="inline-form-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={editSubmitting}
                                  onClick={() => setEditingTaskId(null)}
                                >
                                  Batal
                                </button>
                                <button
                                  type="submit"
                                  className="btn btn-primary btn-sm"
                                  disabled={editSubmitting}
                                >
                                  {editSubmitting
                                    ? "Menyimpan..."
                                    : "Simpan Redistribusi"}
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
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
