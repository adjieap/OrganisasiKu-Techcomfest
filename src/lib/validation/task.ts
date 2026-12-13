import { z } from "zod";
import { isValidIsoCalendarDate } from "@/lib/validation/activity";
import { TASK_STATUSES } from "@/types/domain";

export const divisionNameSchema = z
  .string()
  .trim()
  .min(2, "Nama divisi minimal 2 karakter.")
  .max(80, "Nama divisi maksimal 80 karakter.");

export const divisionDescriptionSchema = z
  .string()
  .trim()
  .max(400, "Deskripsi divisi maksimal 400 karakter.")
  .default("");

export const divisionCoordinatorSchema = z
  .string()
  .nullish()
  .transform((val) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine(
    (val) => val === null || val.length <= 100,
    "Nama koordinator divisi maksimal 100 karakter."
  );

export const createDivisionSchema = z
  .object({
    name: divisionNameSchema,
    description: divisionDescriptionSchema.optional().default(""),
    coordinatorName: divisionCoordinatorSchema,
  })
  .strict();

export const updateDivisionCoordinatorSchema = z
  .union([
    z
      .string()
      .trim()
      .max(100, "Nama koordinator divisi maksimal 100 karakter.")
      .transform((val) => (val.length > 0 ? val : null)),
    z.null(),
  ])
  .optional();

export const updateDivisionSchema = z
  .object({
    name: divisionNameSchema.optional(),
    description: z
      .string()
      .trim()
      .max(400, "Deskripsi divisi maksimal 400 karakter.")
      .optional(),
    coordinatorName: updateDivisionCoordinatorSchema,
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.description !== undefined ||
      data.coordinatorName !== undefined,
    { message: "Minimal satu kolom divisi harus diperbarui." }
  );

export const taskTitleSchema = z
  .string()
  .trim()
  .min(3, "Judul tugas minimal 3 karakter.")
  .max(160, "Judul tugas maksimal 160 karakter.");

export const taskDescriptionSchema = z
  .string()
  .trim()
  .max(1000, "Catatan tugas maksimal 1000 karakter.")
  .default("");

export const taskAssigneeNameSchema = z
  .string()
  .trim()
  .min(2, "Nama penanggung jawab (PIC) minimal 2 karakter.")
  .max(100, "Nama penanggung jawab maksimal 100 karakter.");

export const taskDueDateSchema = z
  .string()
  .trim()
  .refine(
    isValidIsoCalendarDate,
    "Format tenggat tugas harus YYYY-MM-DD yang valid."
  );

export const taskDivisionIdSchema = z
  .string()
  .trim()
  .min(1, "Divisi tugas wajib dipilih.");

export const taskAssigneeUserIdSchema = z
  .string()
  .nullish()
  .transform((val) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  });

export const createTaskSchema = z
  .object({
    divisionId: taskDivisionIdSchema,
    title: taskTitleSchema,
    description: taskDescriptionSchema.optional().default(""),
    assigneeName: taskAssigneeNameSchema,
    assigneeUserId: taskAssigneeUserIdSchema,
    dueDate: taskDueDateSchema,
    status: z.enum(TASK_STATUSES).optional().default("todo"),
  })
  .strict();

export const updateTaskAssigneeUserIdSchema = z
  .union([
    z
      .string()
      .trim()
      .transform((val) => (val.length > 0 ? val : null)),
    z.null(),
  ])
  .optional();

export const updateTaskSchema = z
  .object({
    divisionId: taskDivisionIdSchema.optional(),
    title: taskTitleSchema.optional(),
    description: z
      .string()
      .trim()
      .max(1000, "Catatan tugas maksimal 1000 karakter.")
      .optional(),
    assigneeName: taskAssigneeNameSchema.optional(),
    assigneeUserId: updateTaskAssigneeUserIdSchema,
    dueDate: taskDueDateSchema.optional(),
    status: z.enum(TASK_STATUSES).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.divisionId !== undefined ||
      data.title !== undefined ||
      data.description !== undefined ||
      data.assigneeName !== undefined ||
      data.assigneeUserId !== undefined ||
      data.dueDate !== undefined ||
      data.status !== undefined,
    { message: "Minimal satu perubahan tugas harus disertakan." }
  );

export type CreateDivisionPayload = z.infer<typeof createDivisionSchema>;
export type UpdateDivisionPayload = z.infer<typeof updateDivisionSchema>;
export type CreateTaskPayload = z.infer<typeof createTaskSchema>;
export type UpdateTaskPayload = z.infer<typeof updateTaskSchema>;
