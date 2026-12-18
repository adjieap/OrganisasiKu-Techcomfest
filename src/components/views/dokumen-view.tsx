"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  DOMAIN_ROLE_LABELS,
  useDemoWorkspace,
} from "@/components/demo-provider";
import {
  AlertIcon,
  EditIcon,
  ExternalLinkIcon,
  FolderIcon,
  LockIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/icons";
import { DocumentCategoryBadge } from "@/components/status-badges";
import {
  apiCreateActivityDocument,
  apiDeleteActivityDocument,
  apiListWorkspaceDocuments,
  apiUpdateActivityDocument,
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_VISIBILITY_LABELS,
} from "@/lib/api/documents";
import { ClientApiError } from "@/lib/auth/client";
import { formatIndonesianDate, isValidExternalHttpUrl } from "@/lib/demo";
import type { ActivityDocumentDTO } from "@/types/document";
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_VISIBILITIES,
  type DocumentCategory,
  type DocumentVisibility,
} from "@/types/domain";

function extractDomainHost(rawUrl: string): string | null {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, "");
    return host || null;
  } catch {
    return null;
  }
}

function isSimulatedDemoDocUrl(rawUrl: string): boolean {
  return rawUrl.includes("drive.google.com/file/d/demo-");
}

function visibilityBadgeClass(visibility: DocumentVisibility): string {
  switch (visibility) {
    case "all_committee":
      return "badge badge-neutral";
    case "internal_only":
      return "badge badge-archive";
    case "admin_only":
      return "badge badge-warn";
  }
}

const DEMO_CATEGORY_MAP: Record<
  DocumentCategory,
  "Proposal" | "Surat" | "Notulen" | "LPJ"
> = {
  proposal: "Proposal",
  surat: "Surat",
  notulen: "Notulen",
  lpj: "LPJ",
};

const DEMO_VISIBILITY_MAP: Record<
  DocumentVisibility,
  "Seluruh Panitia" | "Internal Organisasi" | "Pengurus & Koordinator"
> = {
  all_committee: "Seluruh Panitia",
  internal_only: "Internal Organisasi",
  admin_only: "Pengurus & Koordinator",
};

export default function DokumenView() {
  const {
    runtimeMode,
    resolveHref,
    activeWorkspace,
    data,
    prodActivities,
    reloadActivities,
    canCreateActivity,
    addDocumentLink,
    updateDocumentLink,
    deleteDocumentLink,
    showNotice,
  } = useDemoWorkspace();

  const isProduction = runtimeMode === "production_auth";
  const activeWorkspaceId = isProduction ? (activeWorkspace?.id ?? null) : null;

  const [categoryFilter, setCategoryFilter] = useState<"all" | DocumentCategory>(
    "all"
  );
  const [activityFilter, setActivityFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState<string | null>(null);
  const [prodDocs, setProdDocs] = useState<ActivityDocumentDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Add document link inline form
  const [showAddForm, setShowAddForm] = useState(false);
  const [formActivityId, setFormActivityId] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formCategory, setFormCategory] = useState<DocumentCategory>("proposal");
  const [formVisibility, setFormVisibility] =
    useState<DocumentVisibility>("all_committee");
  const [formUrl, setFormUrl] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Inline edit state
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState<DocumentCategory>("proposal");
  const [editVisibility, setEditVisibility] =
    useState<DocumentVisibility>("all_committee");
  const [editUrl, setEditUrl] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Shared delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<ActivityDocumentDTO | null>(
    null
  );
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const reloadDocuments = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!activeWorkspaceId) return;
    const controller = new AbortController();
    let active = true;

    async function fetchDocs() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const fetched = await apiListWorkspaceDocuments(
          activeWorkspaceId!,
          {},
          { signal: controller.signal }
        );
        if (!active || controller.signal.aborted) return;
        setProdDocs(fetched);
        setLoadedWorkspaceId(activeWorkspaceId);
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        setErrorMessage(
          error instanceof ClientApiError
            ? error.message
            : "Gagal memuat daftar Cloud Document."
        );
      } finally {
        if (active && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchDocs();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeWorkspaceId, reloadNonce]);

  const editableActivities = useMemo(() => {
    if (!isProduction) {
      return data.activities.filter((a) => a.status !== "archived");
    }
    return prodActivities.filter((a) => !a.isArchived && a.canEdit);
  }, [isProduction, data.activities, prodActivities]);

  const allActivitiesForFilter = useMemo(() => {
    if (!isProduction) {
      return data.activities.map((a) => ({ id: a.id, title: a.title }));
    }
    return prodActivities.map((a) => ({ id: a.id, title: a.title }));
  }, [isProduction, data.activities, prodActivities]);

  const allDocuments = useMemo<ActivityDocumentDTO[]>(() => {
    if (isProduction) {
      return loadedWorkspaceId === activeWorkspaceId ? prodDocs : [];
    }
    const demoDocs = data.activities.flatMap((act) =>
      act.documents.map((doc) => ({
        id: doc.id,
        workspaceId: activeWorkspace?.id ?? "demo",
        activityId: act.id,
        activityTitle: act.title,
        activityPeriod: act.period || null,
        isActivityArchived: act.status === "archived",
        title: doc.title,
        category: doc.category.toLowerCase() as DocumentCategory,
        externalUrl: doc.url,
        visibility: (doc.visibility === "Internal Organisasi"
          ? "internal_only"
          : doc.visibility === "Pengurus & Koordinator"
            ? "admin_only"
            : "all_committee") as DocumentVisibility,
        notes: "",
        canEdit: canCreateActivity && act.status !== "archived",
        canDelete: canCreateActivity && act.status !== "archived",
        createdByUserId: "demo",
        creatorName: "Pengurus Demo",
        createdAt: `${doc.updatedAt}T00:00:00.000Z`,
        updatedAt: `${doc.updatedAt}T00:00:00.000Z`,
      }))
    );
    return canCreateActivity
      ? demoDocs
      : demoDocs.filter((doc) => doc.visibility !== "admin_only");
  }, [
    isProduction,
    loadedWorkspaceId,
    activeWorkspaceId,
    prodDocs,
    data.activities,
    activeWorkspace?.id,
    canCreateActivity,
  ]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allDocuments.filter((doc) => {
      if (categoryFilter !== "all" && doc.category !== categoryFilter) {
        return false;
      }
      if (activityFilter !== "all" && doc.activityId !== activityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.activityTitle.toLowerCase().includes(q) ||
        doc.notes.toLowerCase().includes(q)
      );
    });
  }, [allDocuments, categoryFilter, activityFilter, searchQuery]);

  const categoryCounts = useMemo(() => {
    const counts: Record<"all" | DocumentCategory, number> = {
      all: allDocuments.length,
      proposal: 0,
      surat: 0,
      notulen: 0,
      lpj: 0,
    };
    for (const doc of allDocuments) {
      counts[doc.category] += 1;
    }
    return counts;
  }, [allDocuments]);

  const effectiveFormActivityId =
    formActivityId && editableActivities.some((a) => a.id === formActivityId)
      ? formActivityId
      : (editableActivities[0]?.id ?? "");

  const hasActiveFilter =
    Boolean(searchQuery.trim()) ||
    categoryFilter !== "all" ||
    activityFilter !== "all";

  const activeRoleLabel = activeWorkspace
    ? DOMAIN_ROLE_LABELS[activeWorkspace.role]
    : "Anggota";

  const handleCreateDocument = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeWorkspace || formSubmitting) return;

    if (!effectiveFormActivityId) {
      setFormError(
        "Buat minimal satu kegiatan aktif sebelum menambahkan tautan dokumen."
      );
      return;
    }
    if (formTitle.trim().length < 3) {
      setFormError("Judul dokumen minimal 3 karakter.");
      return;
    }
    if (!isValidExternalHttpUrl(formUrl)) {
      setFormError(
        "Masukkan tautan eksternal yang valid (diawali https:// atau http://)."
      );
      return;
    }

    if (!isProduction) {
      addDocumentLink(effectiveFormActivityId, {
        title: formTitle.trim(),
        category: DEMO_CATEGORY_MAP[formCategory],
        url: formUrl.trim(),
        visibility: DEMO_VISIBILITY_MAP[formVisibility],
      });
      setFormTitle("");
      setFormUrl("");
      setFormNotes("");
      setShowAddForm(false);
      setFormError(null);
      return;
    }

    setFormSubmitting(true);
    setFormError(null);
    try {
      await apiCreateActivityDocument(
        activeWorkspace.id,
        effectiveFormActivityId,
        {
          title: formTitle.trim(),
          category: formCategory,
          externalUrl: formUrl.trim(),
          visibility: formVisibility,
          notes: formNotes.trim(),
        }
      );
      setFormTitle("");
      setFormUrl("");
      setFormNotes("");
      setShowAddForm(false);
      showNotice("Tautan dokumen berhasil ditambahkan.");
      reloadDocuments();
      await reloadActivities();
    } catch (error) {
      setFormError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal menambahkan tautan dokumen."
      );
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleSaveEdit = async (event: FormEvent, doc: ActivityDocumentDTO) => {
    event.preventDefault();
    if (editSubmitting) return;
    if (editTitle.trim().length < 3) {
      setEditError("Judul dokumen minimal 3 karakter.");
      return;
    }
    if (!isValidExternalHttpUrl(editUrl)) {
      setEditError(
        "Masukkan tautan eksternal yang valid (diawali https:// atau http://)."
      );
      return;
    }

    if (!isProduction) {
      updateDocumentLink(doc.activityId, doc.id, {
        title: editTitle.trim(),
        category: DEMO_CATEGORY_MAP[editCategory],
        url: editUrl.trim(),
        visibility: DEMO_VISIBILITY_MAP[editVisibility],
      });
      setEditingDocId(null);
      setEditError(null);
      return;
    }

    if (!activeWorkspace) return;
    setEditSubmitting(true);
    setEditError(null);
    try {
      await apiUpdateActivityDocument(
        activeWorkspace.id,
        doc.activityId,
        doc.id,
        {
          title: editTitle.trim(),
          category: editCategory,
          externalUrl: editUrl.trim(),
          visibility: editVisibility,
          notes: editNotes.trim(),
        }
      );
      setEditingDocId(null);
      showNotice("Tautan dokumen berhasil diperbarui.");
      reloadDocuments();
      await reloadActivities();
    } catch (error) {
      setEditError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal memperbarui tautan dokumen."
      );
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteLoading) return;
    if (!isProduction) {
      deleteDocumentLink(deleteTarget.activityId, deleteTarget.id);
      setDeleteTarget(null);
      setDeleteError(null);
      return;
    }
    if (!activeWorkspace) return;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await apiDeleteActivityDocument(
        activeWorkspace.id,
        deleteTarget.activityId,
        deleteTarget.id
      );
      showNotice(`Tautan "${deleteTarget.title}" berhasil dihapus.`);
      setDeleteTarget(null);
      reloadDocuments();
      await reloadActivities();
    } catch (error) {
      setDeleteError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal menghapus tautan dokumen."
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <AppShell
      title="Cloud Document"
      subtitle={
        activeWorkspace
          ? `${activeWorkspace.name} · Tautan dokumen administrasi terpusat`
          : "Tautan dokumen administrasi ruang kerja"
      }
      actions={
        canCreateActivity ? (
          <button
            type="button"
            className="btn btn-sand"
            disabled={editableActivities.length === 0}
            title={
              editableActivities.length === 0
                ? "Buat kegiatan aktif terlebih dahulu untuk menautkan dokumen"
                : undefined
            }
            onClick={() => {
              setEditingDocId(null);
              setShowAddForm((prev) => !prev);
              setFormError(null);
            }}
          >
            <PlusIcon size={15} />
            <span>{showAddForm ? "Tutup Form" : "Tambah Tautan"}</span>
          </button>
        ) : undefined
      }
    >
      {!canCreateActivity ? (
        <div className="detail-banner" role="status">
          <LockIcon size={16} style={{ flexShrink: 0 }} />
          <span>
            Anda melihat tautan dokumen yang diizinkan untuk peran{" "}
            <strong>{activeRoleLabel}</strong> (dokumen khusus admin otomatis
            disembunyikan).
          </span>
        </div>
      ) : null}

      {showAddForm && canCreateActivity ? (
        <section className="panel" aria-label="Tambah tautan dokumen baru">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Tambah Tautan Cloud Document</h2>
              <p className="panel-subtitle">
                Cukup tempel tautan Google Drive, Docs, atau Notion — berkas
                tetap tersimpan aman di penyimpanan Anda.
              </p>
            </div>
          </div>
          <form
            className="inline-form"
            onSubmit={(e) => void handleCreateDocument(e)}
            noValidate
          >
            {formError ? (
              <div className="inline-form-full field-error" role="alert">
                {formError}
              </div>
            ) : null}
            <div className="field-group inline-form-full">
              <label htmlFor="hub-doc-title" className="field-label">
                Judul Dokumen
              </label>
              <input
                id="hub-doc-title"
                type="text"
                className="input"
                placeholder="Contoh: Proposal Utama INFEST 2026 (Rev. 3)"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                disabled={formSubmitting}
                required
              />
            </div>
            <div className="field-group">
              <label htmlFor="hub-doc-activity" className="field-label">
                Program Kerja / Kegiatan
              </label>
              <select
                id="hub-doc-activity"
                className="select"
                value={effectiveFormActivityId}
                onChange={(e) => setFormActivityId(e.target.value)}
                disabled={formSubmitting}
              >
                {editableActivities.map((act) => (
                  <option key={act.id} value={act.id}>
                    {act.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="hub-doc-category" className="field-label">
                Kategori
              </label>
              <select
                id="hub-doc-category"
                className="select"
                value={formCategory}
                onChange={(e) =>
                  setFormCategory(e.target.value as DocumentCategory)
                }
                disabled={formSubmitting}
              >
                {DOCUMENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {DOCUMENT_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="hub-doc-visibility" className="field-label">
                Visibilitas Peran
              </label>
              <select
                id="hub-doc-visibility"
                className="select"
                value={formVisibility}
                onChange={(e) =>
                  setFormVisibility(e.target.value as DocumentVisibility)
                }
                disabled={formSubmitting}
              >
                {DOCUMENT_VISIBILITIES.map((vis) => (
                  <option key={vis} value={vis}>
                    {DOCUMENT_VISIBILITY_LABELS[vis]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="hub-doc-url" className="field-label">
                Tautan Eksternal (HTTPS)
              </label>
              <input
                id="hub-doc-url"
                type="url"
                className="input"
                placeholder="https://drive.google.com/..."
                value={formUrl}
                onChange={(e) => setFormUrl(e.target.value)}
                disabled={formSubmitting}
                required
              />
            </div>
            <div className="field-group inline-form-full">
              <label htmlFor="hub-doc-notes" className="field-label">
                Catatan Versi / Keterangan (Opsional)
              </label>
              <input
                id="hub-doc-notes"
                type="text"
                className="input"
                placeholder="Contoh: Menunggu tanda tangan Dekanat"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                disabled={formSubmitting}
              />
            </div>
            <div className="inline-form-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={formSubmitting}
                onClick={() => setShowAddForm(false)}
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={formSubmitting}
              >
                {formSubmitting ? "Menyimpan..." : "Simpan Tautan"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="panel" aria-label="Filter Cloud Document">
        <div
          className="panel-body"
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
        >
          <div className="toolbar-row">
            <div className="search-box">
              <span className="search-icon" aria-hidden="true">
                <SearchIcon size={15} />
              </span>
              <label htmlFor="search-documents" className="sr-only">
                Cari dokumen
              </label>
              <input
                id="search-documents"
                type="search"
                className="input search-input"
                placeholder="Cari judul dokumen, kegiatan, atau catatan..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <label
                htmlFor="doc-activity-filter"
                style={{
                  fontSize: "0.8125rem",
                  color: "var(--ink-secondary)",
                  whiteSpace: "nowrap",
                }}
              >
                Kegiatan
              </label>
              <select
                id="doc-activity-filter"
                className="select"
                style={{ width: "auto", minWidth: 165 }}
                value={activityFilter}
                onChange={(e) => setActivityFilter(e.target.value)}
              >
                <option value="all">Semua Kegiatan</option>
                {allActivitiesForFilter.map((act) => (
                  <option key={act.id} value={act.id}>
                    {act.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            className="filter-tabs"
            role="group"
            aria-label="Filter kategori dokumen"
          >
            {(["all", ...DOCUMENT_CATEGORIES] as const).map((cat) => {
              const selected = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={selected}
                  className={`filter-tab ${selected ? "active" : ""}`}
                  onClick={() => setCategoryFilter(cat)}
                >
                  <span>
                    {cat === "all" ? "Semua" : DOCUMENT_CATEGORY_LABELS[cat]}
                  </span>
                  <span className="filter-tab-count">{categoryCounts[cat]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="cloud-doc-list-heading">
        <div className="panel-header">
          <div>
            <h2 id="cloud-doc-list-heading" className="panel-title">
              Daftar Tautan Dokumen{" "}
              <span
                className="tabular-nums"
                style={{ color: "var(--ink-muted)", fontWeight: 500 }}
              >
                ({filteredDocuments.length})
              </span>
            </h2>
            <p className="panel-subtitle">
              Seluruh tautan Proposal, Surat, Notulen, dan LPJ tetap tersimpan
              rapi untuk estafet kepengurusan.
            </p>
          </div>
          {isProduction ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={reloadDocuments}
              disabled={loading}
            >
              <RefreshIcon size={14} />
              <span>Muat Ulang</span>
            </button>
          ) : null}
        </div>

        {errorMessage ? (
          <div className="empty-state" role="alert">
            <AlertIcon size={22} style={{ color: "var(--status-danger-text)" }} />
            <h3 className="empty-title">Gagal memuat Cloud Document</h3>
            <p className="empty-desc">{errorMessage}</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={reloadDocuments}
            >
              Coba Lagi
            </button>
          </div>
        ) : isProduction && loading && allDocuments.length === 0 ? (
          <div
            className="skeleton-list"
            role="status"
            aria-live="polite"
            aria-label="Memuat daftar dokumen"
          >
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="skeleton-row">
                <div className="skeleton-line lg w-60" />
                <div className="skeleton-line w-80" />
              </div>
            ))}
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="empty-state">
            <FolderIcon size={24} style={{ color: "var(--ink-muted)" }} />
            <h3 className="empty-title">
              {allDocuments.length === 0
                ? "Belum ada tautan dokumen tercatat"
                : "Tidak ada dokumen yang sesuai filter"}
            </h3>
            <p className="empty-desc">
              {allDocuments.length === 0
                ? "Tautkan Proposal, Surat, Notulen, atau LPJ dari Google Drive agar mudah ditemukan pengurus tanpa menggali grup chat."
                : "Ubah kata kunci pencarian atau atur ulang filter kategori dan kegiatan."}
            </p>
            {hasActiveFilter ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 8 }}
                onClick={() => {
                  setSearchQuery("");
                  setCategoryFilter("all");
                  setActivityFilter("all");
                }}
              >
                Atur Ulang Filter
              </button>
            ) : null}
          </div>
        ) : (
          <div>
            {filteredDocuments.map((doc) => {
              const host = extractDomainHost(doc.externalUrl);
              const isSimulatedDoc =
                !isProduction && isSimulatedDemoDocUrl(doc.externalUrl);
              const isEditingThis = editingDocId === doc.id;
              return (
                <div key={doc.id}>
                  <div className="doc-row">
                    <div
                      style={{
                        minWidth: 0,
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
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
                            fontSize: "0.92rem",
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
                          gap: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        <DocumentCategoryBadge category={doc.category} />
                        <span className={visibilityBadgeClass(doc.visibility)}>
                          {DOCUMENT_VISIBILITY_LABELS[doc.visibility]}
                        </span>
                        {isSimulatedDoc ? (
                          <span
                            className="badge badge-archive"
                            title="Tautan contoh khusus Mode Demo (bukan berkas Google Drive sungguhan)"
                          >
                            Tautan Simulasi
                          </span>
                        ) : null}
                        {doc.isActivityArchived ? (
                          <span className="badge badge-archive">Arsip</span>
                        ) : null}
                      </div>

                      <div className="deadline-meta tabular-nums">
                        <Link
                          href={resolveHref(`/kegiatan/${doc.activityId}`)}
                          style={{
                            color: "var(--accent-forest)",
                            fontWeight: 600,
                          }}
                        >
                          {doc.activityTitle}
                        </Link>
                        {doc.activityPeriod ? ` · Periode ${doc.activityPeriod}` : ""}{" "}
                        · Oleh {doc.creatorName} · Diperbarui{" "}
                        {formatIndonesianDate(doc.updatedAt.slice(0, 10))}
                      </div>
                      {doc.notes ? (
                        <span
                          style={{
                            fontSize: "0.78rem",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {doc.notes}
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
                              `"${doc.title}" adalah tautan simulasi Mode Demo. Tambahkan tautan HTTPS Anda sendiri untuk menguji pembukaan dokumen langsung.`
                            )
                          }
                        >
                          <span>Simulasi Demo</span>
                        </button>
                      ) : (
                        <a
                          href={doc.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary btn-sm"
                        >
                          <span>Buka Tautan</span>
                          <ExternalLinkIcon size={13} />
                        </a>
                      )}
                      {doc.canEdit && !doc.isActivityArchived ? (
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
                            setShowAddForm(false);
                            setEditingDocId(doc.id);
                            setEditTitle(doc.title);
                            setEditCategory(doc.category);
                            setEditVisibility(doc.visibility);
                            setEditUrl(doc.externalUrl);
                            setEditNotes(doc.notes ?? "");
                            setEditError(null);
                          }}
                        >
                          <EditIcon size={14} />
                        </button>
                      ) : null}
                      {doc.canDelete ? (
                        <button
                          type="button"
                          className="icon-btn icon-btn-danger"
                          title="Hapus tautan dokumen"
                          aria-label={`Hapus tautan ${doc.title}`}
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(doc);
                          }}
                        >
                          <TrashIcon size={14} />
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {isEditingThis ? (
                    <form
                      className="inline-edit-box"
                      onSubmit={(e) => void handleSaveEdit(e, doc)}
                      noValidate
                    >
                      {editError ? (
                        <div className="inline-form-full field-error" role="alert">
                          {editError}
                        </div>
                      ) : null}
                      <div className="field-group inline-form-full">
                        <label
                          htmlFor={`hub-edit-title-${doc.id}`}
                          className="field-label"
                        >
                          Judul Dokumen
                        </label>
                        <input
                          id={`hub-edit-title-${doc.id}`}
                          type="text"
                          className="input"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          disabled={editSubmitting}
                          required
                        />
                      </div>
                      <div className="field-group">
                        <label
                          htmlFor={`hub-edit-cat-${doc.id}`}
                          className="field-label"
                        >
                          Kategori
                        </label>
                        <select
                          id={`hub-edit-cat-${doc.id}`}
                          className="select"
                          value={editCategory}
                          onChange={(e) =>
                            setEditCategory(e.target.value as DocumentCategory)
                          }
                          disabled={editSubmitting}
                        >
                          {DOCUMENT_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {DOCUMENT_CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field-group">
                        <label
                          htmlFor={`hub-edit-vis-${doc.id}`}
                          className="field-label"
                        >
                          Visibilitas
                        </label>
                        <select
                          id={`hub-edit-vis-${doc.id}`}
                          className="select"
                          value={editVisibility}
                          onChange={(e) =>
                            setEditVisibility(
                              e.target.value as DocumentVisibility
                            )
                          }
                          disabled={editSubmitting}
                        >
                          {DOCUMENT_VISIBILITIES.map((vis) => (
                            <option key={vis} value={vis}>
                              {DOCUMENT_VISIBILITY_LABELS[vis]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field-group inline-form-full">
                        <label
                          htmlFor={`hub-edit-url-${doc.id}`}
                          className="field-label"
                        >
                          Tautan Eksternal
                        </label>
                        <input
                          id={`hub-edit-url-${doc.id}`}
                          type="url"
                          className="input"
                          value={editUrl}
                          onChange={(e) => setEditUrl(e.target.value)}
                          disabled={editSubmitting}
                          required
                        />
                      </div>
                      {isProduction ? (
                        <div className="field-group inline-form-full">
                          <label
                            htmlFor={`hub-edit-notes-${doc.id}`}
                            className="field-label"
                          >
                            Catatan Versi (Opsional)
                          </label>
                          <input
                            id={`hub-edit-notes-${doc.id}`}
                            type="text"
                            className="input"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            disabled={editSubmitting}
                          />
                        </div>
                      ) : null}
                      <div className="inline-form-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={editSubmitting}
                          onClick={() => setEditingDocId(null)}
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={editSubmitting}
                        >
                          {editSubmitting ? "Menyimpan..." : "Simpan Perubahan"}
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Tautan Dokumen?"
        description={`Tautan "${deleteTarget?.title ?? ""}" akan dihapus dari daftar Cloud Document. Berkas asli di Google Drive atau penyimpanan eksternal Anda tidak ikut terhapus.`}
        confirmLabel="Hapus Tautan"
        loading={deleteLoading}
        error={deleteError}
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => {
          if (!deleteLoading) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      />
    </AppShell>
  );
}
