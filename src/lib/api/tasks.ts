import { ClientApiError } from "@/lib/auth/client";
import type { EventHealthSummary } from "@/lib/demo";
import type {
  CreateDivisionPayload,
  CreateTaskPayload,
  UpdateDivisionPayload,
  UpdateTaskPayload,
} from "@/lib/validation/task";
import type {
  ActivityDivisionDTO,
  ActivityHealthSummaryDTO,
  ActivityTaskDTO,
  WorkspaceDeadlinesOverviewDTO,
} from "@/types/task";
import type {
  MyTasksOverviewDTO,
  WorkspaceWorkloadOverviewDTO,
} from "@/types/workload";

export function toEventHealthSummary(
  dto: ActivityHealthSummaryDTO | undefined,
  isArchived: boolean
): EventHealthSummary {
  if (!dto || dto.totalNonCancelledTasks === 0) {
    return {
      completedCount: 0,
      nonCancelledCount: 0,
      cancelledCount: dto?.cancelledTasks ?? 0,
      overdueIncompleteCount: 0,
      completionPercentage: null,
      warningState: isArchived ? "archived" : "no_data",
      warningLabel: isArchived ? "Arsip · Hanya Baca" : "Belum Ada Data",
    };
  }

  if (isArchived) {
    return {
      completedCount: dto.completedTasks,
      nonCancelledCount: dto.totalNonCancelledTasks,
      cancelledCount: dto.cancelledTasks,
      overdueIncompleteCount: 0,
      completionPercentage: dto.completionPercentage,
      warningState: "archived",
      warningLabel: "Arsip · Hanya Baca",
    };
  }

  if (dto.needsAttention) {
    return {
      completedCount: dto.completedTasks,
      nonCancelledCount: dto.totalNonCancelledTasks,
      cancelledCount: dto.cancelledTasks,
      overdueIncompleteCount: dto.overdueTasks,
      completionPercentage: dto.completionPercentage,
      warningState: "needs_attention",
      warningLabel: "Perlu Perhatian",
    };
  }

  return {
    completedCount: dto.completedTasks,
    nonCancelledCount: dto.totalNonCancelledTasks,
    cancelledCount: dto.cancelledTasks,
    overdueIncompleteCount: 0,
    completionPercentage: dto.completionPercentage,
    warningState: "on_track",
    warningLabel: "Sesuai Jadwal",
  };
}

async function readTaskErrorMessage(
  res: Response,
  fallback: string
): Promise<{ message: string; code: string }> {
  try {
    const json = (await res.json()) as {
      message?: string;
      code?: string;
      error?: { message?: string; code?: string };
    };
    return {
      message: json.error?.message ?? json.message ?? fallback,
      code: json.error?.code ?? json.code ?? "ERROR",
    };
  } catch {
    return { message: fallback, code: "ERROR" };
  }
}

export async function apiListActivityDivisions(
  workspaceId: string,
  activityId: string,
  options: { signal?: AbortSignal } = {}
): Promise<ActivityDivisionDTO[]> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/divisions`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    }
  );
  if (!res.ok) {
    const err = await readTaskErrorMessage(
      res,
      "Gagal memuat daftar divisi kegiatan."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { divisions: ActivityDivisionDTO[] };
  return Array.isArray(data.divisions) ? data.divisions : [];
}

export async function apiCreateActivityDivision(
  workspaceId: string,
  activityId: string,
  payload: CreateDivisionPayload
): Promise<ActivityDivisionDTO> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/divisions`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const err = await readTaskErrorMessage(
      res,
      "Gagal menambahkan divisi baru."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { division: ActivityDivisionDTO };
  return data.division;
}

export async function apiUpdateActivityDivision(
  workspaceId: string,
  activityId: string,
  divisionId: string,
  payload: UpdateDivisionPayload
): Promise<ActivityDivisionDTO> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/divisions/${encodeURIComponent(divisionId)}`,
    {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const err = await readTaskErrorMessage(res, "Gagal memperbarui divisi.");
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { division: ActivityDivisionDTO };
  return data.division;
}

export async function apiDeleteActivityDivision(
  workspaceId: string,
  activityId: string,
  divisionId: string
): Promise<void> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/divisions/${encodeURIComponent(divisionId)}`,
    {
      method: "DELETE",
      credentials: "same-origin",
    }
  );
  if (!res.ok) {
    const err = await readTaskErrorMessage(res, "Gagal menghapus divisi.");
    throw new ClientApiError(err.message, res.status, err.code);
  }
}

export async function apiListActivityTasks(
  workspaceId: string,
  activityId: string,
  options: { signal?: AbortSignal } = {}
): Promise<ActivityTaskDTO[]> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/tasks`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    }
  );
  if (!res.ok) {
    const err = await readTaskErrorMessage(
      res,
      "Gagal memuat daftar tugas kegiatan."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { tasks: ActivityTaskDTO[] };
  return Array.isArray(data.tasks) ? data.tasks : [];
}

export async function apiCreateActivityTask(
  workspaceId: string,
  activityId: string,
  payload: CreateTaskPayload
): Promise<ActivityTaskDTO> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/tasks`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const err = await readTaskErrorMessage(res, "Gagal menambahkan tugas baru.");
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { task: ActivityTaskDTO };
  return data.task;
}

export async function apiUpdateActivityTask(
  workspaceId: string,
  activityId: string,
  taskId: string,
  payload: UpdateTaskPayload
): Promise<ActivityTaskDTO> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const err = await readTaskErrorMessage(res, "Gagal memperbarui tugas.");
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { task: ActivityTaskDTO };
  return data.task;
}

export async function apiGetWorkspaceDeadlines(
  workspaceId: string,
  limit = 8,
  options: { signal?: AbortSignal } = {}
): Promise<WorkspaceDeadlinesOverviewDTO> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/deadlines?limit=${encodeURIComponent(String(limit))}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    }
  );
  if (!res.ok) {
    const err = await readTaskErrorMessage(
      res,
      "Gagal memuat tenggat mendatang ruang kerja."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
  return (await res.json()) as WorkspaceDeadlinesOverviewDTO;
}

export async function apiGetWorkspaceWorkload(
  workspaceId: string,
  query: { readonly activityId?: string; readonly divisionId?: string } = {},
  options: { signal?: AbortSignal } = {}
): Promise<WorkspaceWorkloadOverviewDTO> {
  const params = new URLSearchParams();
  if (query.activityId) params.set("activityId", query.activityId);
  if (query.divisionId) params.set("divisionId", query.divisionId);
  const qs = params.toString();

  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/workload${qs ? `?${qs}` : ""}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    }
  );
  if (!res.ok) {
    const err = await readTaskErrorMessage(
      res,
      "Gagal memuat data pantauan beban kerja."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
  return (await res.json()) as WorkspaceWorkloadOverviewDTO;
}

export async function apiGetMyWorkspaceTasks(
  workspaceId: string,
  query: { readonly activityId?: string } = {},
  options: { signal?: AbortSignal } = {}
): Promise<MyTasksOverviewDTO> {
  const params = new URLSearchParams();
  if (query.activityId) params.set("activityId", query.activityId);
  const qs = params.toString();

  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/my-tasks${qs ? `?${qs}` : ""}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    }
  );
  if (!res.ok) {
    const err = await readTaskErrorMessage(
      res,
      "Gagal memuat daftar tugas pribadi Anda."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
  return (await res.json()) as MyTasksOverviewDTO;
}
