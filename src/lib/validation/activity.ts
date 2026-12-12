import { z } from "zod";
import {
  ACTIVITY_STATUSES,
  EDITABLE_ACTIVITY_STATUSES,
} from "@/types/domain";

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Validates that a string is a real Gregorian calendar date in `YYYY-MM-DD`
 * format (e.g. rejects `2026-02-29` and `2026-04-31`).
 */
export function isValidIsoCalendarDate(value: string): boolean {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export const activityTitleSchema = z
  .string()
  .trim()
  .min(3, "Nama kegiatan minimal 3 karakter.")
  .max(120, "Nama kegiatan maksimal 120 karakter.");

export const activityChairNameSchema = z
  .string()
  .trim()
  .min(2, "Nama Ketua Panitia minimal 2 karakter.")
  .max(100, "Nama Ketua Panitia maksimal 100 karakter.");

export const activityDescriptionSchema = z
  .string()
  .trim()
  .max(1000, "Deskripsi kegiatan maksimal 1000 karakter.")
  .default("");

export const activityPeriodSchema = z
  .string()
  .nullish()
  .transform((val) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine(
    (val) => val === null || val.length <= 40,
    "Metadata periode maksimal 40 karakter."
  );

export const activityLocationSchema = z
  .string()
  .nullish()
  .transform((val) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine(
    (val) => val === null || val.length <= 160,
    "Lokasi pelaksanaan maksimal 160 karakter."
  );

export const activityIsoDateSchema = z
  .string()
  .trim()
  .refine(
    isValidIsoCalendarDate,
    "Format tanggal harus YYYY-MM-DD yang valid."
  );

export const createActivitySchema = z
  .object({
    title: activityTitleSchema,
    chairName: activityChairNameSchema,
    startDate: activityIsoDateSchema,
    endDate: activityIsoDateSchema,
    status: z.enum(EDITABLE_ACTIVITY_STATUSES).optional().default("planned"),
    description: activityDescriptionSchema.optional().default(""),
    period: activityPeriodSchema,
    location: activityLocationSchema,
  })
  .strict()
  .refine((data) => data.endDate >= data.startDate, {
    message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
    path: ["endDate"],
  });

/**
 * Editable activity update schema.
 *
 * Security boundary:
 * - Strictly allows only editable statuses (`planned`, `active`, `completed`).
 * - Archiving MUST use the dedicated atomic `POST .../archive` endpoint.
 * - Rejects unknown fields (`workspaceId`, `archivedAt`, `archivedByUserId`,
 *   `createdByUserId`, `id`, etc.) via `.strict()`.
 */
export const updateActivitySchema = z
  .object({
    title: activityTitleSchema,
    chairName: activityChairNameSchema,
    startDate: activityIsoDateSchema,
    endDate: activityIsoDateSchema,
    status: z.enum(EDITABLE_ACTIVITY_STATUSES),
    description: activityDescriptionSchema.optional().default(""),
    period: activityPeriodSchema,
    location: activityLocationSchema,
  })
  .strict()
  .refine((data) => data.endDate >= data.startDate, {
    message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
    path: ["endDate"],
  });

export const activityListQuerySchema = z
  .object({
    status: z.enum(ACTIVITY_STATUSES).optional(),
    period: z
      .string()
      .trim()
      .max(40, "Filter periode maksimal 40 karakter.")
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    q: z
      .string()
      .trim()
      .max(100, "Kata kunci pencarian maksimal 100 karakter.")
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
  })
  .strict();

export type CreateActivityPayload = z.infer<typeof createActivitySchema>;
export type UpdateActivityPayload = z.infer<typeof updateActivitySchema>;
export type ParsedActivityListQuery = z.infer<typeof activityListQuerySchema>;
