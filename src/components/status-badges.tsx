import type {
  DemoActivityStatus,
  DemoDocumentCategory,
  DemoTaskStatus,
  EventHealthSummary,
} from "@/lib/demo";

export const ACTIVITY_STATUS_LABELS: Record<DemoActivityStatus, string> = {
  active: "Aktif",
  planned: "Direncanakan",
  completed: "Selesai",
  archived: "Diarsipkan",
};

export const TASK_STATUS_LABELS: Record<DemoTaskStatus, string> = {
  todo: "Belum Mulai",
  in_progress: "Berjalan",
  done: "Selesai",
  cancelled: "Dibatalkan",
};

export function ActivityStatusBadge({ status }: { status: DemoActivityStatus }) {
  const className =
    status === "active"
      ? "badge badge-ok"
      : status === "planned"
        ? "badge badge-info"
        : status === "completed"
          ? "badge badge-completed"
          : "badge badge-archive";

  return (
    <span className={className}>
      {status === "active" ? (
        <span className="badge-dot" aria-hidden="true" />
      ) : null}
      {ACTIVITY_STATUS_LABELS[status]}
    </span>
  );
}

export function EventHealthBadge({ health }: { health: EventHealthSummary }) {
  if (health.warningState === "needs_attention") {
    return (
      <span className="badge badge-warn">
        {health.warningLabel} · {health.overdueIncompleteCount} terlambat
      </span>
    );
  }
  if (health.warningState === "on_track") {
    return <span className="badge badge-ok">{health.warningLabel}</span>;
  }
  if (health.warningState === "archived") {
    return <span className="badge badge-archive">{health.warningLabel}</span>;
  }
  return <span className="badge badge-archive">{health.warningLabel}</span>;
}

export function EventHealthProgress({
  health,
  showBadge = true,
}: {
  health: EventHealthSummary;
  showBadge?: boolean;
}) {
  const percent = health.completionPercentage ?? 0;
  const fillClass =
    health.warningState === "needs_attention"
      ? "progress-fill warn"
      : health.warningState === "archived"
        ? "progress-fill archive"
        : "progress-fill";

  return (
    <div className="health-cell">
      <div className="progress-row">
        <span className="progress-percent">
          {health.completionPercentage === null
            ? showBadge
              ? "—"
              : "Belum Ada Data"
            : `${percent}%`}
        </span>
        <span className="progress-fraction">
          {health.completedCount}/{health.nonCancelledCount} tugas
        </span>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Progres tugas ${health.completionPercentage === null ? "belum ada data" : `${percent} persen`}`}
      >
        <div className={fillClass} style={{ width: `${percent}%` }} />
      </div>
      {showBadge ? (
        <div>
          <EventHealthBadge health={health} />
        </div>
      ) : null}
    </div>
  );
}

export function DocumentCategoryBadge({
  category,
}: {
  category: DemoDocumentCategory | "proposal" | "surat" | "notulen" | "lpj";
}) {
  const normalized = category.toLowerCase();
  const label =
    normalized === "proposal"
      ? "Proposal"
      : normalized === "surat"
        ? "Surat"
        : normalized === "notulen"
          ? "Notulen"
          : "LPJ";
  const cls =
    normalized === "proposal"
      ? "badge badge-cat-proposal"
      : normalized === "surat"
        ? "badge badge-cat-surat"
        : normalized === "notulen"
          ? "badge badge-cat-notulen"
          : "badge badge-cat-lpj";
  return <span className={cls}>{label}</span>;
}
