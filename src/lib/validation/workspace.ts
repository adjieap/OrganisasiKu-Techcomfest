import { z } from "zod";
import { WORKSPACE_MODES, type WorkspaceMode } from "@/types/domain";

export const RESERVED_WORKSPACE_SLUGS = new Set([
  "api",
  "auth",
  "login",
  "logout",
  "register",
  "onboarding",
  "kegiatan",
  "pengaturan",
  "settings",
  "dashboard",
  "admin",
  "new",
  "workspace",
  "workspaces",
]);

export function slugifyWorkspaceName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 48);
}

export const workspaceNameSchema = z
  .string()
  .trim()
  .min(3, "Nama ruang kerja minimal 3 karakter.")
  .max(80, "Nama ruang kerja maksimal 80 karakter.");

export const workspaceSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Slug ruang kerja minimal 3 karakter.")
  .max(48, "Slug ruang kerja maksimal 48 karakter.")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug hanya boleh menggunakan huruf kecil, angka, dan tanda hubung (-)."
  )
  .refine(
    (slug) => !RESERVED_WORKSPACE_SLUGS.has(slug),
    "Slug tersebut dicadangkan oleh sistem. Gunakan slug lain."
  );

export const workspaceDescriptionSchema = z
  .string()
  .trim()
  .max(400, "Deskripsi ruang kerja maksimal 400 karakter.")
  .default("");

export const workspacePeriodSchema = z
  .string()
  .trim()
  .max(40, "Metadata periode maksimal 40 karakter.")
  .optional()
  .transform((val) => (val && val.length > 0 ? val : null));

export const createWorkspaceSchema = z
  .object({
    name: workspaceNameSchema,
    slug: workspaceSlugSchema,
    mode: z.enum(WORKSPACE_MODES).default("organization"),
    description: workspaceDescriptionSchema.optional().default(""),
    activePeriod: workspacePeriodSchema,
  })
  .strict();

export const updateWorkspaceSettingsSchema = z
  .object({
    name: workspaceNameSchema,
    description: workspaceDescriptionSchema,
    activePeriod: workspacePeriodSchema,
  })
  .strict();

export type CreateWorkspacePayload = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceSettingsPayload = z.infer<
  typeof updateWorkspaceSettingsSchema
>;

export function getInitialCreatorRoleForMode(
  mode: WorkspaceMode
): "admin_ketua_organisasi" | "ketua_panitia_independen" {
  return mode === "independent"
    ? "ketua_panitia_independen"
    : "admin_ketua_organisasi";
}
