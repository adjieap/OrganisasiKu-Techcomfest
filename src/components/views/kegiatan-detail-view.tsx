"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { ActivityFormModal } from "@/components/activity-modal";
import { AppShell } from "@/components/app-shell";
import { useDemoWorkspace } from "@/components/demo-provider";
import {
  AlertIcon,
  ChevronRightIcon,
  EditIcon,
  ExternalLinkIcon,
  LockIcon,
  PlusIcon,
} from "@/components/icons";
import {
  ActivityStatusBadge,
  DocumentCategoryBadge,
  EventHealthBadge,
  EventHealthProgress,
} from "@/components/status-badges";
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

export default function KegiatanDetailPage() {
  const params = useParams<{ id: string }>();
  const activityId = typeof params.id === "string" ? params.id : "";

  const {
    data,
    referenceDate,
    createActivity,
    updateActivity,
    updateActivityStatus,
    updateTaskStatus,
    addTask,
    addDocumentLink,
  } = useDemoWorkspace();

  const activity = useMemo(
    () => data.activities.find((item) => item.id === activityId) ?? null,
    [data.activities, activityId],
  );

  const [selectedDivisionId, setSelectedDivisionId] = useState<string>("all");
  const [editOpen, setEditOpen] = useState(false);

  // Inline add task state
  const [showAddTask, setShowAddTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDivisionId, setTaskDivisionId] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskDueDate, setTaskDueDate] = useState(() => addDaysToIso(referenceDate, 5));
  const [taskError, setTaskError] = useState<string | null>(null);

  // Inline add document link state
  const [showAddDoc, setShowAddDoc] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docCategory, setDocCategory] = useState<DemoDocumentCategory>("Proposal");
  const [docUrl, setDocUrl] = useState("");
  const [docVisibility, setDocVisibility] =
    useState<DemoDocumentLink["visibility"]>("Seluruh Panitia");
  const [docError, setDocError] = useState<string | null>(null);

  const memberMap = useMemo(
    () => new Map(data.members.map((member) => [member.id, member])),
    [data.members],
  );

  if (!activity) {
    return (
      <AppShell title="Kegiatan Tidak Ditemukan">
        <div className="panel">
          <div className="empty-state">
            <h2 className="empty-title">Data kegiatan tidak ditemukan</h2>
            <p className="empty-desc">
              Kegiatan mungkin telah dihapus dari data demo lokal atau alamat tautan tidak valid.
            </p>
            <Link href="/kegiatan" className="btn btn-primary btn-sm" style={{ marginTop: 8 }}>
              Kembali ke Daftar Kegiatan
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const isArchived = activity.status === "archived";
  const health = calculateActivityHealth(activity, referenceDate);
  const divisionMap = new Map(activity.divisions.map((div) => [div.id, div.name]));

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

  const handleAddTask = (event: FormEvent) => {
    event.preventDefault();
    if (isArchived) return;
    if (taskTitle.trim().length < 3) {
      setTaskError("Judul tugas minimal 3 karakter.");
      return;
    }
    if (!effectiveDivisionId) {
      setTaskError("Pilih divisi terlebih dahulu.");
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
  };

  const handleAddDocument = (event: FormEvent) => {
    event.preventDefault();
    if (isArchived) return;
    if (docTitle.trim().length < 3) {
      setDocError("Judul dokumen minimal 3 karakter.");
      return;
    }
    if (!isValidExternalHttpUrl(docUrl)) {
      setDocError("Masukkan tautan eksternal yang valid (diawali https:// atau http://).");
      return;
    }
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
  };

  return (
    <AppShell
      title="Detail Kegiatan"
      subtitle={`Periode ${activity.period} · Ketua Panitia: ${activity.chairName}`}
      actions={
        !isArchived ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setEditOpen(true)}
          >
            <EditIcon size={15} />
            <span>Ubah Kegiatan</span>
          </button>
        ) : (
          <span className="badge badge-archive" style={{ padding: "6px 11px" }}>
            <LockIcon size={14} />
            <span>Arsip · Hanya Baca</span>
          </span>
        )
      }
    >
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Dashboard</Link>
        <ChevronRightIcon size={14} />
        <Link href="/kegiatan">Program &amp; Kegiatan</Link>
        <ChevronRightIcon size={14} />
        <span style={{ color: "var(--ink-primary)", fontWeight: 550 }}>
          {activity.title}
        </span>
      </nav>

      {isArchived ? (
        <div className="detail-banner" role="note">
          <LockIcon size={16} style={{ flexShrink: 0 }} />
          <span>
            Kegiatan ini berada di <strong>Arsip In-App (Hanya Baca)</strong>. Data program,
            tugas, dan tautan dokumen tetap dapat dilihat namun tidak dapat diubah.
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

            <div className="detail-controls">
              <label htmlFor="detail-status-select" className="sr-only">
                Ubah status kegiatan
              </label>
              <select
                id="detail-status-select"
                className="select"
                style={{ width: "auto", minWidth: 165 }}
                value={activity.status}
                disabled={isArchived}
                onChange={(e) =>
                  updateActivityStatus(activity.id, e.target.value as DemoActivityStatus)
                }
              >
                <option value="planned">Status: Direncanakan</option>
                <option value="active">Status: Aktif</option>
                <option value="completed">Status: Selesai</option>
                <option value="archived">Status: Diarsipkan</option>
              </select>
            </div>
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
              <span className="meta-value">{activity.location}</span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Ketua Panitia</span>
              <span className="meta-value">{activity.chairName}</span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Event Health</span>
              <div style={{ marginTop: 2 }}>
                <EventHealthProgress health={health} showBadge={false} />
                <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <EventHealthBadge health={health} />
                  {health.cancelledCount > 0 ? (
                    <span className="kpi-meta">
                      {health.cancelledCount} dibatalkan (dikecualikan)
                    </span>
                  ) : null}
                </div>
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
              {!isArchived ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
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

            {showAddTask && !isArchived ? (
              <form className="inline-form" onSubmit={handleAddTask} noValidate>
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
                    onClick={() => setShowAddTask(false)}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm">
                    Simpan Tugas
                  </button>
                </div>
              </form>
            ) : null}

            {filteredTasks.length === 0 ? (
              <div className="empty-state">
                <h3 className="empty-title">Belum ada tugas pada tampilan ini</h3>
                <p className="empty-desc">
                  {isArchived
                    ? "Tidak ada catatan tugas pada divisi ini."
                    : "Tambahkan tugas baru agar progres divisi dan Event Health dapat dipantau."}
                </p>
              </div>
            ) : (
              <div>
                {filteredTasks.map((task) => {
                  const overdue = !isArchived && isTaskOverdue(task, referenceDate);
                  const daysDelta = diffIsoDays(task.dueDate, referenceDate);
                  const isDone = task.status === "done";
                  const isCancelled = task.status === "cancelled";

                  return (
                    <div key={task.id} className="task-row">
                      <div className="task-left">
                        <input
                          type="checkbox"
                          className="task-checkbox"
                          checked={isDone}
                          disabled={isArchived || isCancelled}
                          aria-label={`Tandai tugas "${task.title}" selesai`}
                          onChange={(e) =>
                            updateTaskStatus(
                              activity.id,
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
                          disabled={isArchived}
                          onChange={(e) =>
                            updateTaskStatus(
                              activity.id,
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
              {!isArchived ? (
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

            {showAddDoc && !isArchived ? (
              <form className="inline-form" onSubmit={handleAddDocument} noValidate>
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
                    required
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="doc-cat" className="field-label">
                    Kategori
                  </label>
                  <select
                    id="doc-cat"
                    className="select"
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value as DemoDocumentCategory)}
                  >
                    <option value="Proposal">Proposal</option>
                    <option value="Surat">Surat</option>
                    <option value="Notulen">Notulen</option>
                    <option value="LPJ">LPJ</option>
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="doc-vis" className="field-label">
                    Visibilitas
                  </label>
                  <select
                    id="doc-vis"
                    className="select"
                    value={docVisibility}
                    onChange={(e) =>
                      setDocVisibility(e.target.value as DemoDocumentLink["visibility"])
                    }
                  >
                    <option value="Seluruh Panitia">Seluruh Panitia</option>
                    <option value="Pengurus & Koordinator">Pengurus &amp; Koordinator</option>
                    <option value="Internal Organisasi">Internal Organisasi</option>
                  </select>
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
                    required
                  />
                </div>
                <div className="inline-form-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowAddDoc(false)}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm">
                    Simpan Tautan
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
                {activity.documents.map((doc) => (
                  <div key={doc.id} className="doc-row">
                    <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <DocumentCategoryBadge category={doc.category} />
                        <span style={{ fontSize: "0.875rem", fontWeight: 550 }}>
                          {doc.title}
                        </span>
                      </div>
                      <span className="deadline-meta tabular-nums">
                        Akses: {doc.visibility} · Diperbarui {formatIndonesianDate(doc.updatedAt)}
                      </span>
                    </div>
                    <a
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="doc-link"
                    >
                      <span>Buka Tautan</span>
                      <ExternalLinkIcon size={13} />
                    </a>
                  </div>
                ))}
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
            </div>

            {activity.divisions.length === 0 ? (
              <div className="empty-state">
                <h3 className="empty-title">Belum ada divisi</h3>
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
                  const coordinator = division.coordinatorMemberId
                    ? memberMap.get(division.coordinatorMemberId)
                    : null;
                  const isSelected = selectedDivisionId === division.id;

                  return (
                    <button
                      key={division.id}
                      type="button"
                      className={`division-item ${isSelected ? "selected" : ""}`}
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
                        Koordinator: {coordinator ? coordinator.name : "Belum ditetapkan"} ·{" "}
                        <span className="tabular-nums">
                          {division.memberIds.length} anggota · {divHealth.completedCount}/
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
                          style={{ width: `${divHealth.completionPercentage ?? 0}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="members-heading">
            <div className="panel-header">
              <div>
                <h2 id="members-heading" className="panel-title">
                  Susunan Kepanitiaan{" "}
                  <span className="tabular-nums" style={{ color: "var(--ink-muted)", fontWeight: 500 }}>
                    ({committeeMembers.length})
                  </span>
                </h2>
                <p className="panel-subtitle">
                  Panitia eksternal hanya memiliki akses pada kegiatan yang diundang.
                </p>
              </div>
            </div>

            {committeeMembers.length === 0 ? (
              <div className="empty-state">
                <h3 className="empty-title">Belum ada anggota tertaut</h3>
                <p className="empty-desc">
                  Kegiatan baru ini belum memiliki anggota kepanitiaan contoh yang ditugaskan.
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
        isOpen={editOpen}
        mode="edit"
        initialActivity={activity}
        defaultPeriod={data.organization.activePeriod}
        defaultStartDate={activity.startDate}
        defaultEndDate={activity.endDate}
        onClose={() => setEditOpen(false)}
        onCreate={createActivity}
        onUpdate={updateActivity}
      />
    </AppShell>
  );
}
