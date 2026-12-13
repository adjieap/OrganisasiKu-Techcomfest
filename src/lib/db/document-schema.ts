import { sql } from "drizzle-orm";
import { check, index, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { activity } from "./activity-schema";
import { user } from "./auth-schema";
import { workspace } from "./workspace-schema";

export const documentCategoryEnum = pgEnum("document_category", [
  "proposal",
  "surat",
  "notulen",
  "lpj",
]);

export const documentVisibilityEnum = pgEnum("document_visibility", [
  "all_committee",
  "internal_only",
  "admin_only",
]);

/**
 * Cloud Document metadata & external link record (MVP scope — PRODUCT.md).
 *
 * Security & product invariants:
 * - Stores ONLY metadata, categories, role-based visibility, and validated
 *   external `https://` or `http://` links (zero binary file storage in MVP).
 * - Strictly scoped to `(workspace_id, activity_id)` with `ON DELETE CASCADE`.
 * - Archived activities lock all document mutations while keeping records
 *   readable in-app according to role visibility.
 */
export const activityDocument = pgTable(
  "activity_document",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    activityId: text("activity_id")
      .notNull()
      .references(() => activity.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    category: documentCategoryEnum("category").notNull(),
    externalUrl: text("external_url").notNull(),
    visibility: documentVisibilityEnum("visibility")
      .notNull()
      .default("all_committee"),
    notes: text("notes").notNull().default(""),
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
  (table) => [
    check(
      "activity_document_title_check",
      sql`char_length(btrim(${table.title})) > 0`
    ),
    check(
      "activity_document_url_scheme_check",
      sql`${table.externalUrl} ~* '^https?://'`
    ),
    index("activity_document_workspace_activity_idx").on(
      table.workspaceId,
      table.activityId
    ),
    index("activity_document_workspace_category_idx").on(
      table.workspaceId,
      table.category
    ),
    index("activity_document_workspace_visibility_idx").on(
      table.workspaceId,
      table.visibility
    ),
    index("activity_document_created_by_idx").on(table.createdByUserId),
  ]
);

export const documentSchema = {
  activityDocument,
};

export type ActivityDocumentRow = typeof activityDocument.$inferSelect;
export type NewActivityDocumentRow = typeof activityDocument.$inferInsert;
