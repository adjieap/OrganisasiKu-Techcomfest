"use client";

import { useEffect, useState, type FormEvent } from "react";
import type {
  CreateActivityInput,
  DemoActivity,
  DemoActivityStatus,
  UpdateActivityInput,
} from "@/lib/demo";
import { CloseIcon } from "./icons";

interface ActivityFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialActivity?: DemoActivity | null;
  defaultPeriod: string;
  defaultStartDate: string;
  defaultEndDate: string;
  onClose: () => void;
  onCreate: (input: CreateActivityInput) => void;
  onUpdate: (activityId: string, input: UpdateActivityInput) => void;
}

export function ActivityFormModal(props: ActivityFormModalProps) {
  if (!props.isOpen) return null;
  const dialogKey = `${props.mode}-${props.initialActivity?.id ?? "new"}-${props.defaultStartDate}`;
  return <ActivityFormDialogInner key={dialogKey} {...props} />;
}

function ActivityFormDialogInner({
  mode,
  initialActivity,
  defaultPeriod,
  defaultStartDate,
  defaultEndDate,
  onClose,
  onCreate,
  onUpdate,
}: ActivityFormModalProps) {
  const isEdit = mode === "edit" && Boolean(initialActivity);
  const [title, setTitle] = useState(isEdit && initialActivity ? initialActivity.title : "");
  const [period, setPeriod] = useState(
    isEdit && initialActivity ? initialActivity.period : defaultPeriod,
  );
  const [location, setLocation] = useState(
    isEdit && initialActivity ? initialActivity.location : "Gedung FSM UNDIP, Tembalang",
  );
  const [chairName, setChairName] = useState(
    isEdit && initialActivity ? initialActivity.chairName : "",
  );
  const [status, setStatus] = useState<DemoActivityStatus>(
    isEdit && initialActivity ? initialActivity.status : "planned",
  );
  const [startDate, setStartDate] = useState(
    isEdit && initialActivity ? initialActivity.startDate : defaultStartDate,
  );
  const [endDate, setEndDate] = useState(
    isEdit && initialActivity ? initialActivity.endDate : defaultEndDate,
  );
  const [description, setDescription] = useState(
    isEdit && initialActivity ? initialActivity.description : "",
  );
  const [divisionsText, setDivisionsText] = useState(
    "Acara, Humas & Publikasi, Perlengkapan",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim().length < 3) {
      setErrorMessage("Nama kegiatan minimal 3 karakter.");
      return;
    }
    if (chairName.trim().length < 2) {
      setErrorMessage("Nama Ketua Panitia wajib diisi.");
      return;
    }
    if (!startDate || !endDate) {
      setErrorMessage("Tanggal mulai dan selesai wajib diisi.");
      return;
    }
    if (endDate < startDate) {
      setErrorMessage("Tanggal selesai tidak boleh lebih awal dari tanggal mulai.");
      return;
    }

    if (mode === "create") {
      const divisionNames = divisionsText
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      const createStatus: Exclude<DemoActivityStatus, "archived"> =
        status === "archived" ? "planned" : status;
      onCreate({
        title,
        period,
        location,
        chairName,
        status: createStatus,
        startDate,
        endDate,
        description,
        divisionNames,
      });
    } else if (initialActivity) {
      onUpdate(initialActivity.id, {
        title,
        period,
        location,
        chairName,
        status,
        startDate,
        endDate,
        description,
      });
    }
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="activity-modal-title"
      >
        <div className="modal-header">
          <h2 id="activity-modal-title" className="modal-title">
            {mode === "create" ? "Buat Program / Kegiatan Baru" : "Ubah Detail Kegiatan"}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Tutup dialog"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="modal-body">
            {errorMessage ? (
              <div className="detail-banner warn" role="alert">
                {errorMessage}
              </div>
            ) : null}

            <div className="field-group">
              <label htmlFor="act-title" className="field-label">
                Nama Program Kerja / Kegiatan
              </label>
              <input
                id="act-title"
                type="text"
                className="input"
                placeholder="Contoh: Pelatihan Kepemimpinan Dasar 2026"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="form-grid-2">
              <div className="field-group">
                <label htmlFor="act-chair" className="field-label">
                  Ketua Panitia
                </label>
                <input
                  id="act-chair"
                  type="text"
                  className="input"
                  placeholder="Nama penanggung jawab"
                  value={chairName}
                  onChange={(e) => setChairName(e.target.value)}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="act-period" className="field-label">
                  Periode (Opsional)
                </label>
                <input
                  id="act-period"
                  type="text"
                  className="input"
                  placeholder="2026/2027"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field-group">
                <label htmlFor="act-start" className="field-label">
                  Tanggal Mulai
                </label>
                <input
                  id="act-start"
                  type="date"
                  className="input tabular-nums"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="act-end" className="field-label">
                  Tanggal Selesai
                </label>
                <input
                  id="act-end"
                  type="date"
                  className="input tabular-nums"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field-group">
                <label htmlFor="act-status" className="field-label">
                  Status Kegiatan
                </label>
                <select
                  id="act-status"
                  className="select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as DemoActivityStatus)}
                >
                  <option value="planned">Direncanakan</option>
                  <option value="active">Aktif</option>
                  <option value="completed">Selesai</option>
                  {mode === "edit" ? (
                    <option value="archived">Diarsipkan (Hanya Baca)</option>
                  ) : null}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="act-location" className="field-label">
                  Lokasi Pelaksanaan
                </label>
                <input
                  id="act-location"
                  type="text"
                  className="input"
                  placeholder="Auditorium / Ruang Sidang"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>
            </div>

            {mode === "create" ? (
              <div className="field-group">
                <label htmlFor="act-divisions" className="field-label">
                  Divisi Kustom Awal
                </label>
                <input
                  id="act-divisions"
                  type="text"
                  className="input"
                  placeholder="Pisahkan dengan koma, misal: Acara, Humas, Logistik"
                  value={divisionsText}
                  onChange={(e) => setDivisionsText(e.target.value)}
                />
                <span className="field-hint">
                  Pisahkan nama divisi kepanitiaan dengan tanda koma.
                </span>
              </div>
            ) : null}

            <div className="field-group">
              <label htmlFor="act-description" className="field-label">
                Ringkasan Kegiatan
              </label>
              <textarea
                id="act-description"
                className="textarea"
                placeholder="Tujuan utama, peserta sasaran, dan keluaran kegiatan..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {mode === "edit" && status === "archived" ? (
              <div className="detail-banner">
                Mengarsipkan kegiatan akan mengunci seluruh tugas dan data kegiatan ke mode hanya baca (read-only).
              </div>
            ) : null}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary">
              {mode === "create" ? "Simpan Kegiatan" : "Simpan Perubahan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DeleteActivityDialogProps {
  activity: DemoActivity | null;
  onCancel: () => void;
  onConfirm: (activityId: string) => void;
}

export function DeleteActivityDialog({
  activity,
  onCancel,
  onConfirm,
}: DeleteActivityDialogProps) {
  useEffect(() => {
    if (!activity) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activity, onCancel]);

  if (!activity) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        className="modal-panel narrow"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        aria-describedby="delete-dialog-desc"
      >
        <div className="modal-header">
          <h2 id="delete-dialog-title" className="modal-title">
            Hapus Kegiatan Demo?
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onCancel}
            aria-label="Tutup konfirmasi"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="modal-body">
          <p id="delete-dialog-desc" style={{ margin: 0, fontSize: "0.875rem", color: "var(--ink-secondary)" }}>
            Kegiatan <strong style={{ color: "var(--ink-primary)" }}>{activity.title}</strong> beserta{" "}
            <strong className="tabular-nums">{activity.tasks.length} tugas</strong> dan{" "}
            <strong className="tabular-nums">{activity.documents.length} tautan dokumen</strong> akan dihapus dari penyimpanan lokal demo. Anda selalu dapat memulihkan contoh awal melalui tombol Reset Data Demo.
          </p>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Batal
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              onConfirm(activity.id);
              onCancel();
            }}
          >
            Hapus Kegiatan
          </button>
        </div>
      </div>
    </div>
  );
}
