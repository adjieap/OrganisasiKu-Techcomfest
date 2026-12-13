"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import {
  validateActivityForm,
  type ActivityFormFieldErrors,
  type ActivityMutationResult,
} from "@/lib/api/activities";
import type {
  CreateActivityInput,
  DemoActivity,
  DemoActivityStatus,
  UpdateActivityInput,
} from "@/lib/demo";
import type { ActivitySummaryDTO } from "@/types/activity";
import { CloseIcon, LockIcon } from "./icons";

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
}

/**
 * Provides dialog accessibility:
 * - Captures trigger element and restores focus on unmount.
 * - Moves initial focus inside the dialog if not already contained.
 * - Traps Tab / Shift+Tab focus strictly within the modal panel.
 * - Closes on Escape unless blocked by an in-flight submission.
 */
function useModalAccessibility(
  panelRef: RefObject<HTMLDivElement | null>,
  onClose: () => void,
  submittingRef?: RefObject<boolean>,
  initialFocusRef?: RefObject<HTMLElement | null>
) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const panel = panelRef.current;

    if (panel) {
      if (initialFocusRef?.current && panel.contains(initialFocusRef.current)) {
        initialFocusRef.current.focus();
      } else if (!panel.contains(document.activeElement)) {
        const focusables = getFocusableElements(panel);
        if (focusables.length > 0) {
          focusables[0]?.focus();
        } else {
          panel.focus();
        }
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!submittingRef?.current) {
          event.preventDefault();
          onCloseRef.current();
        }
        return;
      }

      if (event.key !== "Tab" || !panel) return;
      const focusables = getFocusableElements(panel);
      if (focusables.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || active === panel || !panel.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !panel.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [panelRef, submittingRef, initialFocusRef]);
}

const FIELD_INPUT_IDS: Partial<Record<keyof ActivityFormFieldErrors, string>> = {
  title: "act-title",
  chairName: "act-chair",
  startDate: "act-start",
  endDate: "act-end",
  status: "act-status",
  period: "act-period",
  location: "act-location",
  description: "act-description",
};

interface ActivityFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  runtimeMode?: "production_auth" | "local_demo";
  initialActivity?: DemoActivity | null;
  defaultPeriod: string;
  defaultStartDate: string;
  defaultEndDate: string;
  onClose: () => void;
  onCreate: (
    input: CreateActivityInput
  ) => Promise<ActivityMutationResult<DemoActivity>>;
  onUpdate: (
    activityId: string,
    input: UpdateActivityInput
  ) => Promise<ActivityMutationResult<DemoActivity>>;
}

export function ActivityFormModal(props: ActivityFormModalProps) {
  if (!props.isOpen) return null;
  if (props.mode === "edit" && props.initialActivity?.status === "archived") {
    return null;
  }
  const dialogKey = `${props.mode}-${props.initialActivity?.id ?? "new"}-${props.defaultStartDate}`;
  return <ActivityFormDialogInner key={dialogKey} {...props} />;
}

function ActivityFormDialogInner({
  mode,
  runtimeMode = "production_auth",
  initialActivity,
  defaultPeriod,
  defaultStartDate,
  defaultEndDate,
  onClose,
  onCreate,
  onUpdate,
}: ActivityFormModalProps) {
  const isProduction = runtimeMode === "production_auth";
  const isEdit = mode === "edit" && Boolean(initialActivity);
  const [title, setTitle] = useState(
    isEdit && initialActivity ? initialActivity.title : ""
  );
  const [period, setPeriod] = useState(
    isEdit && initialActivity
      ? initialActivity.period
      : defaultPeriod === "—"
        ? ""
        : defaultPeriod
  );
  const [location, setLocation] = useState(
    isEdit && initialActivity
      ? initialActivity.location
      : isProduction
        ? ""
        : "Gedung FSM UNDIP, Tembalang"
  );
  const [chairName, setChairName] = useState(
    isEdit && initialActivity ? initialActivity.chairName : ""
  );
  const [status, setStatus] = useState<DemoActivityStatus>(
    isEdit && initialActivity ? initialActivity.status : "planned"
  );
  const [startDate, setStartDate] = useState(
    isEdit && initialActivity ? initialActivity.startDate : defaultStartDate
  );
  const [endDate, setEndDate] = useState(
    isEdit && initialActivity ? initialActivity.endDate : defaultEndDate
  );
  const [description, setDescription] = useState(
    isEdit && initialActivity ? initialActivity.description : ""
  );
  const [divisionsText, setDivisionsText] = useState(
    "Acara, Humas & Publikasi, Perlengkapan"
  );
  const [fieldErrors, setFieldErrors] = useState<ActivityFormFieldErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useModalAccessibility(panelRef, onClose, submittingRef, titleInputRef);

  const applyValidationErrors = (errors: ActivityFormFieldErrors) => {
    setFieldErrors(errors);
    const errorKeys = Object.keys(errors) as Array<keyof ActivityFormFieldErrors>;
    const inlineErrorKeys = errorKeys.filter((k) => k !== "form");
    // Avoid duplicating a single inline field error in both top banner and field helper
    setApiError(
      errors.form
        ? errors.form
        : inlineErrorKeys.length > 1
          ? "Periksa kembali beberapa kolom yang ditandai di bawah ini."
          : null
    );
    const firstKey = inlineErrorKeys[0];
    const targetId = firstKey ? FIELD_INPUT_IDS[firstKey] : undefined;
    if (targetId) {
      const target = document.getElementById(targetId);
      if (target instanceof HTMLElement) {
        target.focus();
      }
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) return;

    setApiError(null);
    setFieldErrors({});

    // Enforce backend-aligned required fields, calendar dates, and date range ordering.
    const statusToValidate =
      mode === "create" && status === "archived"
        ? "planned"
        : isProduction && status === "archived"
          ? "archived"
          : status;

    if (!isProduction && mode === "edit" && status === "archived") {
      // Allow local_demo archive selection from modal as before
      const demoCheck = validateActivityForm("edit", {
        title,
        chairName,
        startDate,
        endDate,
        status: "completed",
        period,
        location,
        description,
      });
      if (!demoCheck.ok) {
        applyValidationErrors(demoCheck.fieldErrors);
        return;
      }
    } else {
      const validation = validateActivityForm(mode, {
        title,
        chairName,
        startDate,
        endDate,
        status: statusToValidate,
        period,
        location,
        description,
      });
      if (!validation.ok) {
        applyValidationErrors(validation.fieldErrors);
        return;
      }
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      let result: ActivityMutationResult<DemoActivity>;
      if (mode === "create") {
        const divisionNames = isProduction
          ? []
          : divisionsText
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean);
        const createStatus: Exclude<DemoActivityStatus, "archived"> =
          status === "archived" ? "planned" : status;
        result = await onCreate({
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
        result = await onUpdate(initialActivity.id, {
          title,
          period,
          location,
          chairName,
          status,
          startDate,
          endDate,
          description,
        });
      } else {
        return;
      }

      if (!result.ok) {
        setApiError(result.error);
        return;
      }

      onClose();
    } catch {
      setApiError("Terjadi kesalahan saat menyimpan kegiatan. Coba kembali.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submittingRef.current) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="activity-modal-title"
      >
        <div className="modal-header">
          <h2 id="activity-modal-title" className="modal-title">
            {mode === "create"
              ? "Buat Program / Kegiatan Baru"
              : "Ubah Detail Kegiatan"}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup dialog"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className="modal-body">
            {apiError ? (
              <div className="detail-banner warn" role="alert">
                {apiError}
              </div>
            ) : null}

            <div className="field-group">
              <label htmlFor="act-title" className="field-label">
                Nama Program Kerja / Kegiatan *
              </label>
              <input
                ref={titleInputRef}
                id="act-title"
                type="text"
                className="input"
                placeholder="Contoh: Pelatihan Kepemimpinan Dasar 2026"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.title)}
                aria-describedby={fieldErrors.title ? "act-title-err" : undefined}
                required
              />
              {fieldErrors.title ? (
                <span id="act-title-err" className="field-error">
                  {fieldErrors.title}
                </span>
              ) : null}
            </div>

            <div className="form-grid-2">
              <div className="field-group">
                <label htmlFor="act-chair" className="field-label">
                  Ketua Panitia *
                </label>
                <input
                  id="act-chair"
                  type="text"
                  className="input"
                  placeholder="Nama penanggung jawab"
                  value={chairName}
                  onChange={(e) => setChairName(e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.chairName)}
                  aria-describedby={
                    fieldErrors.chairName ? "act-chair-err" : undefined
                  }
                  required
                />
                {fieldErrors.chairName ? (
                  <span id="act-chair-err" className="field-error">
                    {fieldErrors.chairName}
                  </span>
                ) : null}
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
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.period)}
                />
                {fieldErrors.period ? (
                  <span className="field-error">{fieldErrors.period}</span>
                ) : null}
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field-group">
                <label htmlFor="act-start" className="field-label">
                  Tanggal Mulai *
                </label>
                <input
                  id="act-start"
                  type="date"
                  className="input tabular-nums"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.startDate)}
                  aria-describedby={
                    fieldErrors.startDate ? "act-start-err" : undefined
                  }
                  required
                />
                {fieldErrors.startDate ? (
                  <span id="act-start-err" className="field-error">
                    {fieldErrors.startDate}
                  </span>
                ) : null}
              </div>

              <div className="field-group">
                <label htmlFor="act-end" className="field-label">
                  Tanggal Selesai *
                </label>
                <input
                  id="act-end"
                  type="date"
                  className="input tabular-nums"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.endDate)}
                  aria-describedby={
                    fieldErrors.endDate ? "act-end-err" : undefined
                  }
                  required
                />
                {fieldErrors.endDate ? (
                  <span id="act-end-err" className="field-error">
                    {fieldErrors.endDate}
                  </span>
                ) : null}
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
                  onChange={(e) =>
                    setStatus(e.target.value as DemoActivityStatus)
                  }
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.status)}
                >
                  <option value="planned">Direncanakan</option>
                  <option value="active">Aktif</option>
                  <option value="completed">Selesai</option>
                  {!isProduction && mode === "edit" ? (
                    <option value="archived">Diarsipkan (Hanya Baca)</option>
                  ) : null}
                </select>
                {fieldErrors.status ? (
                  <span className="field-error">{fieldErrors.status}</span>
                ) : null}
              </div>

              <div className="field-group">
                <label htmlFor="act-location" className="field-label">
                  Lokasi Pelaksanaan (Opsional)
                </label>
                <input
                  id="act-location"
                  type="text"
                  className="input"
                  placeholder="Auditorium / Ruang Sidang"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.location)}
                />
                {fieldErrors.location ? (
                  <span className="field-error">{fieldErrors.location}</span>
                ) : null}
              </div>
            </div>

            {!isProduction && mode === "create" ? (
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
                  disabled={submitting}
                />
                <span className="field-hint">
                  Pisahkan nama divisi kepanitiaan dengan tanda koma.
                </span>
              </div>
            ) : null}

            <div className="field-group">
              <label htmlFor="act-description" className="field-label">
                Ringkasan Kegiatan (Opsional)
              </label>
              <textarea
                id="act-description"
                className="textarea"
                placeholder="Tujuan utama, peserta sasaran, dan keluaran kegiatan..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.description)}
              />
              {fieldErrors.description ? (
                <span className="field-error">{fieldErrors.description}</span>
              ) : null}
            </div>

            {!isProduction && mode === "edit" && status === "archived" ? (
              <div className="detail-banner">
                Mengarsipkan kegiatan akan mengunci seluruh tugas dan data kegiatan ke mode hanya baca (read-only).
              </div>
            ) : null}
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting
                ? "Menyimpan..."
                : mode === "create"
                  ? "Simpan Kegiatan"
                  : "Simpan Perubahan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ArchiveActivityDialogProps {
  activity: {
    id: string;
    title: string;
    incompleteTasksCount?: number;
    overdueTasksCount?: number;
  } | null;
  onCancel: () => void;
  onConfirm: (
    activityId: string
  ) => Promise<ActivityMutationResult<ActivitySummaryDTO | DemoActivity>>;
}

export function ArchiveActivityDialog({
  activity,
  onCancel,
  onConfirm,
}: ArchiveActivityDialogProps) {
  if (!activity) return null;
  return (
    <ArchiveActivityDialogInner
      key={activity.id}
      activity={activity}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

function ArchiveActivityDialogInner({
  activity,
  onCancel,
  onConfirm,
}: {
  activity: {
    id: string;
    title: string;
    incompleteTasksCount?: number;
    overdueTasksCount?: number;
  };
  onCancel: () => void;
  onConfirm: ArchiveActivityDialogProps["onConfirm"];
}) {
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const submittingRef = useRef(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const incompleteCount = activity.incompleteTasksCount ?? 0;
  const overdueCount = activity.overdueTasksCount ?? 0;
  const requiresAck = incompleteCount > 0;

  useModalAccessibility(panelRef, onCancel, submittingRef, cancelBtnRef);

  const handleConfirm = async () => {
    if (submittingRef.current || (requiresAck && !acknowledged)) return;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await onConfirm(activity.id);
      if (!result.ok) {
        setErrorMessage(result.error);
        return;
      }
      onCancel();
    } catch {
      setErrorMessage("Gagal mengarsipkan kegiatan. Silakan coba kembali.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submittingRef.current) {
          onCancel();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="modal-panel narrow"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="archive-dialog-title"
        aria-describedby="archive-dialog-desc"
      >
        <div className="modal-header">
          <h2 id="archive-dialog-title" className="modal-title">
            Arsipkan Kegiatan?
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Tutup konfirmasi"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {errorMessage ? (
            <div className="detail-banner warn" role="alert">
              {errorMessage}
            </div>
          ) : null}

          <p
            id="archive-dialog-desc"
            style={{
              margin: 0,
              fontSize: "0.875rem",
              color: "var(--ink-secondary)",
            }}
          >
            Kegiatan{" "}
            <strong style={{ color: "var(--ink-primary)" }}>
              {activity.title}
            </strong>{" "}
            akan dipindahkan ke <strong>Arsip In-App (Hanya Baca)</strong>.
            Tindakan ini <strong>permanen dan tidak dapat dibatalkan</strong> —
            detail, tugas, dan tautan dokumen kegiatan tidak lagi dapat diubah setelah diarsipkan.
          </p>

          {requiresAck ? (
            <div className="info-callout warn" style={{ flexDirection: "column", gap: 8 }}>
              <div>
                <strong>Perhatian sebelum mengarsipkan:</strong> Masih ada{" "}
                <strong className="tabular-nums">{incompleteCount} tugas belum selesai</strong>
                {overdueCount > 0 ? (
                  <>
                    {" "}
                    (<strong className="tabular-nums">{overdueCount} terlambat</strong>)
                  </>
                ) : null}{" "}
                pada kegiatan ini.
              </div>
              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <span>Saya paham kegiatan ini akan dikunci permanen meski masih ada tugas terbuka.</span>
              </label>
            </div>
          ) : null}
        </div>

        <div className="modal-footer">
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={submitting}
          >
            Batal
          </button>
          <button
            type="button"
            className="btn btn-archive-confirm"
            disabled={submitting || (requiresAck && !acknowledged)}
            onClick={() => void handleConfirm()}
          >
            <LockIcon size={14} />
            <span>{submitting ? "Mengarsipkan..." : "Arsipkan Permanen"}</span>
          </button>
        </div>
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
  if (!activity) return null;
  return (
    <DeleteActivityDialogInner
      key={activity.id}
      activity={activity}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

function DeleteActivityDialogInner({
  activity,
  onCancel,
  onConfirm,
}: {
  activity: DemoActivity;
  onCancel: () => void;
  onConfirm: (activityId: string) => void;
}) {
  const submittingRef = useRef(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useModalAccessibility(panelRef, onCancel, submittingRef, cancelBtnRef);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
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
            className="icon-btn"
            onClick={onCancel}
            aria-label="Tutup konfirmasi"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="modal-body">
          <p
            id="delete-dialog-desc"
            style={{
              margin: 0,
              fontSize: "0.875rem",
              color: "var(--ink-secondary)",
            }}
          >
            Kegiatan{" "}
            <strong style={{ color: "var(--ink-primary)" }}>
              {activity.title}
            </strong>{" "}
            beserta{" "}
            <strong className="tabular-nums">
              {activity.tasks.length} tugas
            </strong>{" "}
            dan{" "}
            <strong className="tabular-nums">
              {activity.documents.length} tautan dokumen
            </strong>{" "}
            akan dihapus dari penyimpanan lokal demo. Anda selalu dapat memulihkan
            contoh awal melalui tombol Reset.
          </p>
        </div>

        <div className="modal-footer">
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
          >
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
