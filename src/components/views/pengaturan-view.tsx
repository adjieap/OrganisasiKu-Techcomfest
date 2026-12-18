"use client";

import { useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { DOMAIN_ROLE_LABELS, useAppSession } from "@/components/demo-provider";
import { AlertIcon, LockIcon } from "@/components/icons";
import { formatIndonesianDate } from "@/lib/demo";
import { updateWorkspaceSettingsSchema } from "@/lib/validation/workspace";
import type { WorkspaceSummaryDTO } from "@/types/workspace";

function WorkspaceSettingsForm({
  workspace,
  onSave,
}: {
  workspace: WorkspaceSummaryDTO;
  onSave: (payload: {
    name: string;
    description: string;
    activePeriod: string | null;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const [name, setName] = useState(workspace.name);
  const [activePeriod, setActivePeriod] = useState(workspace.activePeriod ?? "");
  const [description, setDescription] = useState(workspace.description);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState(false);

  const canEdit = workspace.canManageSettings;
  const isDirty =
    name !== workspace.name ||
    activePeriod !== (workspace.activePeriod ?? "") ||
    description !== workspace.description;

  const handleReset = () => {
    setName(workspace.name);
    setActivePeriod(workspace.activePeriod ?? "");
    setDescription(workspace.description);
    setFieldErrors({});
    setErrorMessage(null);
    setSavedNotice(false);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit || !isDirty) return;
    setErrorMessage(null);
    setFieldErrors({});
    setSavedNotice(false);

    const parsed = updateWorkspaceSettingsSchema.safeParse({
      name,
      description,
      activePeriod,
    });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Pengaturan ruang kerja tidak valid."
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await onSave(parsed.data);
      if (!result.ok) {
        setErrorMessage(result.error);
      } else {
        setSavedNotice(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="settings-grid">
      <section className="panel" aria-labelledby="ws-settings-heading">
        <div className="panel-header">
          <div>
            <h2 id="ws-settings-heading" className="panel-title">
              Profil Ruang Kerja
            </h2>
            <p className="panel-subtitle">
              Perbarui nama tampilan, metadata periode opsional, dan deskripsi ruang kerja.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 15 }}>
            {!canEdit ? (
              <div className="detail-banner" role="note">
                <LockIcon size={16} style={{ flexShrink: 0 }} />
                <span>
                  Peran Anda saat ini (<strong>{DOMAIN_ROLE_LABELS[workspace.role]}</strong>)
                  hanya dapat melihat informasi ruang kerja. Perubahan pengaturan
                  hanya diizinkan untuk Admin / Ketua Organisasi atau Ketua Panitia
                  Independen.
                </span>
              </div>
            ) : null}

            {errorMessage ? (
              <div className="info-callout danger" role="alert">
                <AlertIcon size={16} style={{ flexShrink: 0 }} />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            {savedNotice ? (
              <div className="info-callout ok" role="status">
                <span>Perubahan pengaturan ruang kerja berhasil disimpan.</span>
              </div>
            ) : null}

            <div className="field-group">
              <label htmlFor="settings-name" className="field-label">
                Nama Ruang Kerja
              </label>
              <input
                id="settings-name"
                type="text"
                className="input"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSavedNotice(false);
                }}
                disabled={!canEdit || submitting}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? "settings-name-err" : undefined}
                required
              />
              {fieldErrors.name ? (
                <span id="settings-name-err" className="field-error">
                  {fieldErrors.name}
                </span>
              ) : null}
            </div>

            <div className="field-group">
              <label htmlFor="settings-period" className="field-label">
                Periode Aktif (Opsional)
              </label>
              <input
                id="settings-period"
                type="text"
                className="input"
                placeholder="Contoh: 2026/2027"
                value={activePeriod}
                onChange={(e) => {
                  setActivePeriod(e.target.value);
                  setSavedNotice(false);
                }}
                disabled={!canEdit || submitting}
                aria-invalid={Boolean(fieldErrors.activePeriod)}
                aria-describedby={
                  fieldErrors.activePeriod ? "settings-period-err" : undefined
                }
              />
              {fieldErrors.activePeriod ? (
                <span id="settings-period-err" className="field-error">
                  {fieldErrors.activePeriod}
                </span>
              ) : (
                <span className="field-hint">
                  Digunakan untuk pengelompokan dan penyaringan kegiatan antar periode.
                </span>
              )}
            </div>

            <div className="field-group">
              <label htmlFor="settings-description" className="field-label">
                Deskripsi Ruang Kerja
              </label>
              <textarea
                id="settings-description"
                className="textarea"
                rows={4}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setSavedNotice(false);
                }}
                disabled={!canEdit || submitting}
                aria-invalid={Boolean(fieldErrors.description)}
                aria-describedby={
                  fieldErrors.description ? "settings-desc-err" : undefined
                }
                placeholder="Ringkasan ruang lingkup organisasi atau kepanitiaan..."
              />
              {fieldErrors.description ? (
                <span id="settings-desc-err" className="field-error">
                  {fieldErrors.description}
                </span>
              ) : null}
            </div>
          </div>

          <div className="panel-footer">
            {canEdit && isDirty ? (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting}
                onClick={handleReset}
              >
                Urungkan
              </button>
            ) : null}
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!canEdit || submitting || !isDirty}
            >
              {submitting ? "Menyimpan..." : "Simpan Pengaturan"}
            </button>
          </div>
        </form>
      </section>

      <section className="panel" aria-labelledby="ws-meta-heading">
        <div className="panel-header">
          <div>
            <h2 id="ws-meta-heading" className="panel-title">
              Informasi &amp; Otorisasi
            </h2>
            <p className="panel-subtitle">
              Identitas permanen ruang kerja dan keanggotaan aktif Anda.
            </p>
          </div>
        </div>

        <dl className="info-dl">
          <div className="info-dl-row">
            <dt>Alamat Tautan Ruang Kerja</dt>
            <dd className="tabular-nums">/{workspace.slug}</dd>
          </div>
          <div className="info-dl-row">
            <dt>Mode Ruang Kerja</dt>
            <dd>
              {workspace.mode === "independent"
                ? "Kepanitiaan Independen"
                : "Organisasi Mahasiswa"}
            </dd>
          </div>
          <div className="info-dl-row">
            <dt>Peran Anda</dt>
            <dd>
              <span className="badge badge-ok">
                {DOMAIN_ROLE_LABELS[workspace.role]}
              </span>
            </dd>
          </div>
          <div className="info-dl-row">
            <dt>Dibuat Oleh</dt>
            <dd>{workspace.creatorName}</dd>
          </div>
          <div className="info-dl-row">
            <dt>Tanggal Dibuat</dt>
            <dd className="tabular-nums">
              {formatIndonesianDate(workspace.createdAt.slice(0, 10))}
            </dd>
          </div>
          <div className="info-dl-row">
            <dt>Terakhir Diperbarui</dt>
            <dd className="tabular-nums">
              {formatIndonesianDate(workspace.updatedAt.slice(0, 10))}
            </dd>
          </div>
        </dl>

        <div className="panel-body" style={{ borderTop: "1px solid var(--border-subtle)" }}>
          <div className="info-callout" role="note">
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ color: "var(--ink-primary)" }}>
                  Jam Tenang Notifikasi (Quiet Hours)
                </strong>
                <span className="badge badge-archive">Roadmap · Belum Aktif</span>
              </div>
              <span>
                Saat ini OrganisasiKu tidak mengirim notifikasi push atau pengingat
                otomatis di luar aplikasi. Preferensi jam tenang pribadi direncanakan
                pada tahap berikutnya saat sistem pengingat tenggat otomatis tersedia.
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function PengaturanPage() {
  const { activeWorkspace, updateActiveWorkspaceSettings } = useAppSession();

  return (
    <AppShell
      title="Pengaturan Ruang Kerja"
      subtitle={
        activeWorkspace
          ? `${activeWorkspace.name} · /${activeWorkspace.slug}`
          : "Kelola informasi dasar ruang kerja"
      }
    >
      {activeWorkspace ? (
        <WorkspaceSettingsForm
          key={activeWorkspace.id}
          workspace={activeWorkspace}
          onSave={updateActiveWorkspaceSettings}
        />
      ) : null}
    </AppShell>
  );
}
