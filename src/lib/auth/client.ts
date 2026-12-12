import type {
  CreateWorkspacePayload,
  UpdateWorkspaceSettingsPayload,
} from "@/lib/validation/workspace";
import type { AuthenticatedActor } from "@/types/domain";
import type { WorkspaceSummaryDTO } from "@/types/workspace";

export interface SessionApiResponse {
  mode: "production_auth" | "local_demo";
  authenticated: boolean;
  user: AuthenticatedActor | null;
  expiresAt: string | null;
  workspaces: WorkspaceSummaryDTO[];
}

export class ClientApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code = "ERROR") {
    super(message);
    this.name = "ClientApiError";
    this.status = status;
    this.code = code;
  }
}

async function readErrorMessage(res: Response, fallback: string): Promise<{ message: string; code: string }> {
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

export async function fetchServerSession(): Promise<SessionApiResponse> {
  const res = await fetch("/api/session", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) {
    const err = await readErrorMessage(res, "Gagal memuat sesi autentikasi.");
    throw new ClientApiError(err.message, res.status, err.code);
  }
  return (await res.json()) as SessionApiResponse;
}

export async function authSignInEmail(payload: {
  email: string;
  password: string;
}): Promise<void> {
  const res = await fetch("/api/auth/sign-in/email", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await readErrorMessage(
      res,
      res.status === 401
        ? "Email atau kata sandi tidak sesuai."
        : "Gagal masuk. Periksa konfigurasi atau coba kembali."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
}

export async function authSignUpEmail(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<void> {
  const res = await fetch("/api/auth/sign-up/email", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await readErrorMessage(
      res,
      res.status === 422 || res.status === 409
        ? "Email sudah terdaftar atau data pendaftaran tidak valid."
        : "Gagal membuat akun. Silakan coba kembali."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
}

export async function authSignOut(): Promise<void> {
  const res = await fetch("/api/auth/sign-out", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!res.ok && res.status !== 401) {
    const err = await readErrorMessage(res, "Gagal keluar dari sesi.");
    throw new ClientApiError(err.message, res.status, err.code);
  }
}

export async function apiCreateWorkspace(
  payload: CreateWorkspacePayload
): Promise<WorkspaceSummaryDTO> {
  const res = await fetch("/api/workspaces", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await readErrorMessage(res, "Gagal membuat ruang kerja.");
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { workspace: WorkspaceSummaryDTO };
  return data.workspace;
}

export async function apiUpdateWorkspaceSettings(
  workspaceId: string,
  payload: UpdateWorkspaceSettingsPayload
): Promise<WorkspaceSummaryDTO> {
  const res = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await readErrorMessage(res, "Gagal menyimpan pengaturan ruang kerja.");
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { workspace: WorkspaceSummaryDTO };
  return data.workspace;
}
