import { z } from "zod";
import { MEMBERSHIP_STATUSES, WORKSPACE_ROLES } from "@/types/domain";

export const invitationEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(5, "Masukkan alamat email yang valid.")
  .max(254, "Alamat email terlalu panjang.")
  .email("Format alamat email tidak valid.");

export const createWorkspaceInvitationSchema = z
  .object({
    email: invitationEmailSchema,
    role: z.enum(WORKSPACE_ROLES, {
      message: "Peran ruang kerja tidak valid.",
    }),
  })
  .strict();

export const updateWorkspaceMemberSchema = z
  .object({
    role: z
      .enum(WORKSPACE_ROLES, {
        message: "Peran ruang kerja tidak valid.",
      })
      .optional(),
    status: z
      .enum(MEMBERSHIP_STATUSES, {
        message: "Status keanggotaan tidak valid.",
      })
      .optional(),
  })
  .strict()
  .refine((data) => data.role !== undefined || data.status !== undefined, {
    message: "Pilih minimal satu perubahan peran atau status keanggotaan.",
  });

export const invitationTokenSchema = z
  .string()
  .trim()
  .min(20, "Tautan undangan tidak valid.")
  .max(128, "Tautan undangan tidak valid.")
  .regex(/^[A-Za-z0-9_-]+$/, "Format token undangan tidak valid.");

export type CreateWorkspaceInvitationPayload = z.infer<
  typeof createWorkspaceInvitationSchema
>;
export type UpdateWorkspaceMemberPayload = z.infer<
  typeof updateWorkspaceMemberSchema
>;
