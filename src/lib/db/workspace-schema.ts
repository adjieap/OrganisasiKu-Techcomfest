import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

/**
 * Workspace mode aligned with PRODUCT.md:
 * - `organization`: parent student organization managing multiple Program Kerja / Kegiatan
 * - `independent`: standalone independent committee (`panitia independen`)
 */
export const workspaceModeEnum = pgEnum("workspace_mode", [
  "organization",
  "independent",
]);

/**
 * Workspace-scoped membership roles ONLY.
 *
 * Architectural boundary:
 * - `admin_ketua_organisasi` (organization workspace admin)
 * - `anggota_internal` (internal member belonging to the workspace)
 * - `ketua_panitia_independen` (independent committee workspace admin)
 *
 * Event-scoped (`ketua_panitia`, `panitia_eksternal`) and division-scoped
 * (`koordinator_divisi`) roles are intentionally excluded from `workspace_member`
 * so they cannot gain workspace-wide visibility or authority, and so a single
 * user can hold distinct roles across multiple events/divisions in future tables.
 */
export const workspaceRoleEnum = pgEnum("workspace_role", [
  "admin_ketua_organisasi",
  "anggota_internal",
  "ketua_panitia_independen",
]);

export const membershipStatusEnum = pgEnum("membership_status", [
  "active",
  "inactive",
  "revoked",
]);

/**
 * Multi-tenant workspace table.
 * Period (`activePeriod`) is optional metadata/grouping per PRODUCT.md,
 * not a mandatory parent hierarchy table.
 */
export const workspace = pgTable(
  "workspace",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    mode: workspaceModeEnum("mode").notNull().default("organization"),
    description: text("description").notNull().default(""),
    activePeriod: text("active_period"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("workspace_created_by_idx").on(table.createdByUserId)]
);

/**
 * Workspace-level membership linking Better Auth `user` records to a `workspace`.
 * Strictly scoped to workspace-level roles (`workspace_role`). Future event-level
 * and division-level assignment tables will remain separate.
 */
export const workspaceMember = pgTable(
  "workspace_member",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: workspaceRoleEnum("role").notNull(),
    status: membershipStatusEnum("status").notNull().default("active"),
    invitedByUserId: text("invited_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("workspace_member_workspace_user_uidx").on(
      table.workspaceId,
      table.userId
    ),
    index("workspace_member_user_status_idx").on(table.userId, table.status),
    index("workspace_member_workspace_status_idx").on(
      table.workspaceId,
      table.status
    ),
  ]
);

export const workspaceSchema = {
  workspace,
  workspaceMember,
};

export type WorkspaceRow = typeof workspace.$inferSelect;
export type NewWorkspaceRow = typeof workspace.$inferInsert;
export type WorkspaceMemberRow = typeof workspaceMember.$inferSelect;
export type NewWorkspaceMemberRow = typeof workspaceMember.$inferInsert;
