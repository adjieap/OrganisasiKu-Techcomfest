import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import { workspace } from "./workspace-schema";

/**
 * Activity lifecycle status aligned with confirmed Milestone 2 decisions:
 * - `planned`, `active`, `completed`: editable operational states (`archived_at IS NULL`)
 * - `archived`: irreversible read-only archive state (`archived_at IS NOT NULL`)
 */
export const activityStatusEnum = pgEnum("activity_status", [
  "planned",
  "active",
  "completed",
  "archived",
]);

/**
 * Unified `Program Kerja / Kegiatan` operational entity scoped to a single workspace.
 *
 * Confirmed architectural invariants:
 * - One workspace (organization or independent) may contain multiple activities.
 * - `period` is optional metadata for filtering/archiving, never a mandatory parent table.
 * - Production deletion is archive-only (irreversible); `archived_at` is the
 *   authoritative read-only lock timestamp synchronized with `status = 'archived'`.
 * - `start_date` and `end_date` use PostgreSQL `date` (`mode: "string"`, `YYYY-MM-DD`)
 *   with a database-enforced `end_date >= start_date` check constraint.
 */
export const activity = pgTable(
  "activity",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    period: text("period"),
    location: text("location"),
    chairName: text("chair_name").notNull(),
    status: activityStatusEnum("status").notNull().default("planned"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archivedByUserId: text("archived_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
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
    check("activity_date_range_check", sql`${table.endDate} >= ${table.startDate}`),
    check(
      "activity_archive_state_check",
      sql`(${table.status} = 'archived' AND ${table.archivedAt} IS NOT NULL) OR (${table.status} <> 'archived' AND ${table.archivedAt} IS NULL AND ${table.archivedByUserId} IS NULL)`
    ),
    check(
      "activity_required_text_check",
      sql`char_length(btrim(${table.title})) > 0 AND char_length(btrim(${table.chairName})) > 0`
    ),
    index("activity_workspace_status_idx").on(table.workspaceId, table.status),
    index("activity_workspace_period_idx").on(table.workspaceId, table.period),
    index("activity_workspace_created_at_idx").on(
      table.workspaceId,
      table.createdAt
    ),
    index("activity_created_by_idx").on(table.createdByUserId),
  ]
);

export const activitySchema = {
  activity,
};

export type ActivityRow = typeof activity.$inferSelect;
export type NewActivityRow = typeof activity.$inferInsert;
