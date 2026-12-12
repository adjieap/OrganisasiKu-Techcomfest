import { ClientApiError } from "@/lib/auth/client";
import {
  createActivitySchema,
  updateActivitySchema,
  type CreateActivityPayload,
  type UpdateActivityPayload,
} from "@/lib/validation/activity";
import type { ActivityListQuery, ActivitySummaryDTO } from "@/types/activity";

export type ActivityMutationResult<T = ActivitySummaryDTO> =
  | { readonly ok: true; readonly activity: T }
  | { readonly ok: false; readonly error: string; readonly status?: number };

export interface ActivityFormFieldErrors {
  title?: string;
  chairName?: string;
  startDate?: string;
  endDate?: string;
  status?: string;
  period?: string;
  location?: string;
  description?: string;
  form?: string;
}

async function readActivityErrorMessage(
  res: Response,
  fallback: string
): Promise<{ message: string; code: string }> {
  try {
    const json = (await res.json()) as {
      message?: string;
      code?: string;
      error?: { message?: string; code?: string };
    };
    const msg = json.error?.message ?? json.message ?? fallback;
    const code = json.error?.code ?? json.code ?? "ERROR";
    return { message: msg, code };
  } catch {
    return { message: fallback, code: "ERROR" };
  }
}

export async function apiListWorkspaceActivities(
  workspaceId: string,
  query: ActivityListQuery = {},
  options: { signal?: AbortSignal } = {}
): Promise<ActivitySummaryDTO[]> {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.period) params.set("period", query.period);
  if (query.q) params.set("q", query.q);
  const qs = params.toString();

  const url = `/api/workspaces/${encodeURIComponent(workspaceId)}/activities${
    qs ? `?${qs}` : ""
  }`;
  const res = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
  });

  if (!res.ok) {
    const err = await readActivityErrorMessage(
      res,
      "Gagal memuat daftar kegiatan ruang kerja."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { activities: ActivitySummaryDTO[] };
  return Array.isArray(data.activities) ? data.activities : [];
}

export async function apiGetWorkspaceActivity(
  workspaceId: string,
  activityId: string,
  options: { signal?: AbortSignal } = {}
): Promise<ActivitySummaryDTO> {
  const url = `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}`;
  const res = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
  });

  if (!res.ok) {
    const err = await readActivityErrorMessage(
      res,
      res.status === 404
        ? "Kegiatan tidak ditemukan pada ruang kerja ini."
        : "Gagal memuat detail kegiatan."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { activity: ActivitySummaryDTO };
  return data.activity;
}

export async function apiCreateWorkspaceActivity(
  workspaceId: string,
  payload: CreateActivityPayload
): Promise<ActivitySummaryDTO> {
  const url = `/api/workspaces/${encodeURIComponent(workspaceId)}/activities`;
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await readActivityErrorMessage(
      res,
      res.status === 403
        ? "Anda tidak memiliki izin untuk membuat kegiatan pada ruang kerja ini."
        : "Gagal membuat kegiatan baru."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { activity: ActivitySummaryDTO };
  return data.activity;
}

export async function apiUpdateWorkspaceActivity(
  workspaceId: string,
  activityId: string,
  payload: UpdateActivityPayload
): Promise<ActivitySummaryDTO> {
  const url = `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}`;
  const res = await fetch(url, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await readActivityErrorMessage(
      res,
      res.status === 403
        ? "Kegiatan tidak dapat diubah karena izin tidak mencukupi atau sudah diarsipkan."
        : "Gagal menyimpan perubahan kegiatan."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { activity: ActivitySummaryDTO };
  return data.activity;
}

export async function apiArchiveWorkspaceActivity(
  workspaceId: string,
  activityId: string
): Promise<ActivitySummaryDTO> {
  const url = `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/archive`;
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
  });

  if (!res.ok) {
    const err = await readActivityErrorMessage(
      res,
      res.status === 403
        ? "Kegiatan tidak dapat diarsipkan atau sudah berada dalam status arsip."
        : "Gagal mengarsipkan kegiatan."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }

  const data = (await res.json()) as { activity: ActivitySummaryDTO };
  return data.activity;
}

/**
 * Validates create or edit activity form values against the exact backend Zod
 * schemas (`createActivitySchema` / `updateActivitySchema`) and extracts
 * field-level validation messages without duplicating schema rules.
 */
export function validateActivityForm(
  mode: "create" | "edit",
  raw: {
    title: string;
    chairName: string;
    startDate: string;
    endDate: string;
    status: string;
    period: string;
    location: string;
    description: string;
  }
):
  | { readonly ok: true; readonly data: CreateActivityPayload | UpdateActivityPayload }
  | { readonly ok: false; readonly fieldErrors: ActivityFormFieldErrors; readonly summary: string } {
  const schema = mode === "create" ? createActivitySchema : updateActivitySchema;
  const parsed = schema.safeParse({
    title: raw.title,
    chairName: raw.chairName,
    startDate: raw.startDate,
    endDate: raw.endDate,
    status: raw.status,
    period: raw.period,
    location: raw.location,
    description: raw.description,
  });

  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }

  const fieldErrors: ActivityFormFieldErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (
      key === "title" ||
      key === "chairName" ||
      key === "startDate" ||
      key === "endDate" ||
      key === "status" ||
      key === "period" ||
      key === "location" ||
      key === "description"
    ) {
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    } else if (!fieldErrors.form) {
      fieldErrors.form = issue.message;
    }
  }

  const summary =
    parsed.error.issues[0]?.message ?? "Periksa kembali data kegiatan Anda.";
  return { ok: false, fieldErrors, summary };
}

/**
 * Stale-request and out-of-order response guard for workspace-scoped activity
 * fetches. Rejects responses whose sequence number or workspace ID no longer
 * matches the currently active load request.
 */
export function createStaleRequestGuard() {
  let latestSeq = 0;
  let activeKey: string | null = null;

  return {
    begin(key: string): number {
      latestSeq += 1;
      activeKey = key;
      return latestSeq;
    },
    isCurrent(seq: number, key: string): boolean {
      return seq === latestSeq && key === activeKey;
    },
    invalidate(): void {
      latestSeq += 1;
      activeKey = null;
    },
  };
}

/**
 * Executes a production activity mutation (create, update, or archive) with:
 * - No false-positive success state or toast on error.
 * - Safe 401 session-expiry handling.
 * - Optional state refresh on 403 (e.g., concurrent archive lock detected).
 * - Zero unhandled promise rejections.
 */
export async function executeProductionActivityMutation(options: {
  readonly run: () => Promise<ActivitySummaryDTO>;
  readonly onSuccess: (activity: ActivitySummaryDTO) => void | Promise<void>;
  readonly onUnauthorized: () => void;
  readonly onForbiddenRefresh?: () => void | Promise<void>;
  readonly fallbackError: string;
}): Promise<ActivityMutationResult<ActivitySummaryDTO>> {
  try {
    const activity = await options.run();
    await options.onSuccess(activity);
    return { ok: true, activity };
  } catch (error) {
    if (error instanceof ClientApiError && error.status === 401) {
      options.onUnauthorized();
      return {
        ok: false,
        status: 401,
        error: "Sesi Anda telah berakhir. Silakan masuk kembali.",
      };
    }

    if (error instanceof ClientApiError && error.status === 403) {
      if (options.onForbiddenRefresh) {
        try {
          await options.onForbiddenRefresh();
        } catch {
          // Ignore refresh failure so original 403 message is preserved.
        }
      }
      return {
        ok: false,
        status: 403,
        error: error.message || options.fallbackError,
      };
    }

    if (error instanceof ClientApiError) {
      return {
        ok: false,
        status: error.status,
        error: error.message || options.fallbackError,
      };
    }

    return {
      ok: false,
      error: options.fallbackError,
    };
  }
}
