import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import { workspace, workspaceRoleEnum } from "./workspace-schema";

/**
 * Lifecycle status of a workspace-level invitation.
 * - `pending`: active unused invitation (subject to `expires_at`)
 * - `accepted`: atomically redeemed once (`accepted_at IS NOT NULL`)
 * - `revoked`: cancelled by workspace admin (`revoked_at IS NOT NULL`)
 * - `expired`: explicitly marked expired after `expires_at`
 */
export const workspaceInvitationStatusEnum = pgEnum(
  "workspace_invitation_status",
  ["pending", "accepted", "revoked", "expired"]
);

/**
 * Email-bound, single-use workspace invitation records.
 *
 * Security invariants:
 * - Only stores SHA-256 `token_hash` (never plaintext invitation tokens).
 * - Scoped strictly to workspace-level `workspace_role` values (never grants
 *   event/division roles directly via workspace invitations).
 * - Partial unique index prevents duplicate `pending` invitations for the
 *   same normalized `(workspace_id, email)` pair.
 */
export const workspaceInvitation = pgTable(
  "workspace_invitation",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: workspaceRoleEnum("role").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    status: workspaceInvitationStatusEnum("status")
      .notNull()
      .default("pending"),
    invitedByUserId: text("invited_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    acceptedByUserId: text("accepted_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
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
      "workspace_invitation_email_check",
      sql`${table.email} = lower(btrim(${table.email})) AND position('@' in ${table.email}) > 1`
    ),
    check(
      "workspace_invitation_status_consistency_check",
      sql`(${table.status} = 'accepted' AND ${table.acceptedAt} IS NOT NULL AND ${table.revokedAt} IS NULL) OR (${table.status} = 'revoked' AND ${table.revokedAt} IS NOT NULL AND ${table.acceptedAt} IS NULL) OR (${table.status} IN ('pending', 'expired') AND ${table.acceptedAt} IS NULL AND ${table.revokedAt} IS NULL)`
    ),
    uniqueIndex("workspace_invitation_pending_workspace_email_uidx")
      .on(table.workspaceId, table.email)
      .where(sql`${table.status} = 'pending'`),
    index("workspace_invitation_workspace_status_idx").on(
      table.workspaceId,
      table.status
    ),
    index("workspace_invitation_workspace_email_idx").on(
      table.workspaceId,
      table.email
    ),
    index("workspace_invitation_invited_by_idx").on(table.invitedByUserId),
  ]
);

export const invitationSchema = {
  workspaceInvitation,
};

export type WorkspaceInvitationRow = typeof workspaceInvitation.$inferSelect;
export type NewWorkspaceInvitationRow = typeof workspaceInvitation.$inferInsert;
