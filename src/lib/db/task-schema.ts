import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { activity } from "./activity-schema";
import { user } from "./auth-schema";
import { workspace } from "./workspace-schema";

/**
 * Task lifecycle statuses (`Task and Monitoring`).
 * `cancelled` tasks are excluded from Event Health denominators.
 * `done` tasks synchronize with `completed_at IS NOT NULL`.
 */
export const taskStatusEnum = pgEnum("task_status", [
  "todo",
  "in_progress",
  "done",
  "cancelled",
]);

/**
 * Custom Division (`Divisi Kustom`) configured per `Program Kerja / Kegiatan`.
 * Allows every event to define its own division structure without rigid
 * organization-wide templates.
 */
export const activityDivision = pgTable(
  "activity_division",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    activityId: text("activity_id")
      .notNull()
      .references(() => activity.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    coordinatorName: text("coordinator_name"),
    sortOrder: integer("sort_order").notNull().default(0),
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
      "activity_division_name_check",
      sql`char_length(btrim(${table.name})) > 0`
    ),
    uniqueIndex("activity_division_activity_name_uidx").on(
      table.activityId,
      sql`lower(btrim(${table.name}))`
    ),
    index("activity_division_workspace_activity_idx").on(
      table.workspaceId,
      table.activityId
    ),
    index("activity_division_created_by_idx").on(table.createdByUserId),
  ]
);

/**
 * Operational Task (`Task and Monitoring`) scoped strictly to a workspace,
 * activity, and custom division.
 */
export const activityTask = pgTable(
  "activity_task",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    activityId: text("activity_id")
      .notNull()
      .references(() => activity.id, { onDelete: "cascade" }),
    divisionId: text("division_id")
      .notNull()
      .references(() => activityDivision.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    assigneeName: text("assignee_name").notNull(),
    assigneeUserId: text("assignee_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    status: taskStatusEnum("status").notNull().default("todo"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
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
      "activity_task_required_text_check",
      sql`char_length(btrim(${table.title})) > 0 AND char_length(btrim(${table.assigneeName})) > 0`
    ),
    check(
      "activity_task_completion_state_check",
      sql`(${table.status} = 'done' AND ${table.completedAt} IS NOT NULL) OR (${table.status} <> 'done' AND ${table.completedAt} IS NULL)`
    ),
    index("activity_task_activity_division_idx").on(
      table.activityId,
      table.divisionId
    ),
    index("activity_task_workspace_status_due_idx").on(
      table.workspaceId,
      table.status,
      table.dueDate
    ),
    index("activity_task_activity_status_idx").on(
      table.activityId,
      table.status
    ),
    index("activity_task_created_by_idx").on(table.createdByUserId),
  ]
);

export const taskSchema = {
  activityDivision,
  activityTask,
};

export type ActivityDivisionRow = typeof activityDivision.$inferSelect;
export type NewActivityDivisionRow = typeof activityDivision.$inferInsert;
export type ActivityTaskRow = typeof activityTask.$inferSelect;
export type NewActivityTaskRow = typeof activityTask.$inferInsert;
