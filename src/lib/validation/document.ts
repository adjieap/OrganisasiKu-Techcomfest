import { z } from "zod";
import { DOCUMENT_CATEGORIES, DOCUMENT_VISIBILITIES } from "@/types/domain";

/**
 * Validates that a document link is a clean external HTTP(S) URL with a valid
 * hostname (rejects `javascript:`, `data:`, `file:`, relative paths, etc.).
 */
export function isSafeExternalDocumentUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    return parsed.hostname.trim().length > 0;
  } catch {
    return false;
  }
}

export const documentTitleSchema = z
  .string()
  .trim()
  .min(3, "Judul dokumen minimal 3 karakter.")
  .max(160, "Judul dokumen maksimal 160 karakter.");

export const documentUrlSchema = z
  .string()
  .trim()
  .max(2048, "Tautan dokumen maksimal 2048 karakter.")
  .refine(
    isSafeExternalDocumentUrl,
    "Masukkan tautan eksternal yang valid (diawali https:// atau http://)."
  );

export const documentNotesSchema = z
  .string()
  .trim()
  .max(500, "Catatan metadata dokumen maksimal 500 karakter.");

export const createDocumentSchema = z
  .object({
    title: documentTitleSchema,
    category: z.enum(DOCUMENT_CATEGORIES),
    externalUrl: documentUrlSchema,
    visibility: z
      .enum(DOCUMENT_VISIBILITIES)
      .optional()
      .default("all_committee"),
    notes: documentNotesSchema.optional().default(""),
  })
  .strict();

export const updateDocumentSchema = z
  .object({
    title: documentTitleSchema.optional(),
    category: z.enum(DOCUMENT_CATEGORIES).optional(),
    externalUrl: documentUrlSchema.optional(),
    visibility: z.enum(DOCUMENT_VISIBILITIES).optional(),
    notes: documentNotesSchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.title !== undefined ||
      data.category !== undefined ||
      data.externalUrl !== undefined ||
      data.visibility !== undefined ||
      data.notes !== undefined,
    { message: "Minimal satu kolom dokumen harus diperbarui." }
  );

export const documentListQuerySchema = z
  .object({
    category: z.enum(DOCUMENT_CATEGORIES).optional(),
    activityId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .optional(),
    q: z
      .string()
      .trim()
      .max(120, "Kata kunci pencarian maksimal 120 karakter.")
      .optional(),
  })
  .strict();

export type CreateDocumentPayload = z.infer<typeof createDocumentSchema>;
export type UpdateDocumentPayload = z.infer<typeof updateDocumentSchema>;
export type DocumentListQueryPayload = z.infer<typeof documentListQuerySchema>;
