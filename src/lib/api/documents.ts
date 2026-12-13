import { ClientApiError } from "@/lib/auth/client";
import type {
  CreateDocumentPayload,
  UpdateDocumentPayload,
} from "@/lib/validation/document";
import type { ActivityDocumentDTO, DocumentListQuery } from "@/types/document";
import type { DocumentCategory, DocumentVisibility } from "@/types/domain";

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  proposal: "Proposal",
  surat: "Surat",
  notulen: "Notulen",
  lpj: "LPJ",
};

export const DOCUMENT_VISIBILITY_LABELS: Record<DocumentVisibility, string> = {
  all_committee: "Seluruh Panitia",
  internal_only: "Internal Organisasi",
  admin_only: "Khusus Admin / Pengurus Inti",
};

async function readDocumentErrorMessage(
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

export async function apiListWorkspaceDocuments(
  workspaceId: string,
  query: DocumentListQuery = {},
  options: { signal?: AbortSignal } = {}
): Promise<ActivityDocumentDTO[]> {
  const params = new URLSearchParams();
  if (query.category) params.set("category", query.category);
  if (query.activityId) params.set("activityId", query.activityId);
  if (query.q) params.set("q", query.q);
  const qs = params.toString();

  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/documents${qs ? `?${qs}` : ""}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    }
  );
  if (!res.ok) {
    const err = await readDocumentErrorMessage(
      res,
      "Gagal memuat daftar Cloud Document ruang kerja."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { documents: ActivityDocumentDTO[] };
  return Array.isArray(data.documents) ? data.documents : [];
}

export async function apiListActivityDocuments(
  workspaceId: string,
  activityId: string,
  options: { signal?: AbortSignal } = {}
): Promise<ActivityDocumentDTO[]> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/documents`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    }
  );
  if (!res.ok) {
    const err = await readDocumentErrorMessage(
      res,
      "Gagal memuat tautan dokumen kegiatan."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { documents: ActivityDocumentDTO[] };
  return Array.isArray(data.documents) ? data.documents : [];
}

export async function apiCreateActivityDocument(
  workspaceId: string,
  activityId: string,
  payload: CreateDocumentPayload
): Promise<ActivityDocumentDTO> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/documents`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const err = await readDocumentErrorMessage(
      res,
      "Gagal menambahkan tautan dokumen."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { document: ActivityDocumentDTO };
  return data.document;
}

export async function apiUpdateActivityDocument(
  workspaceId: string,
  activityId: string,
  documentId: string,
  payload: UpdateDocumentPayload
): Promise<ActivityDocumentDTO> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/documents/${encodeURIComponent(documentId)}`,
    {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const err = await readDocumentErrorMessage(
      res,
      "Gagal memperbarui tautan dokumen."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
  const data = (await res.json()) as { document: ActivityDocumentDTO };
  return data.document;
}

export async function apiDeleteActivityDocument(
  workspaceId: string,
  activityId: string,
  documentId: string
): Promise<void> {
  const res = await fetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/activities/${encodeURIComponent(activityId)}/documents/${encodeURIComponent(documentId)}`,
    {
      method: "DELETE",
      credentials: "same-origin",
    }
  );
  if (!res.ok) {
    const err = await readDocumentErrorMessage(
      res,
      "Gagal menghapus tautan dokumen."
    );
    throw new ClientApiError(err.message, res.status, err.code);
  }
}
