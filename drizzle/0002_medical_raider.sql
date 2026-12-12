CREATE TYPE "public"."activity_status" AS ENUM('planned', 'active', 'completed', 'archived');--> statement-breakpoint
CREATE TABLE "activity" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"period" text,
	"location" text,
	"chair_name" text NOT NULL,
	"status" "activity_status" DEFAULT 'planned' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"archived_at" timestamp with time zone,
	"archived_by_user_id" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_date_range_check" CHECK ("activity"."end_date" >= "activity"."start_date"),
	CONSTRAINT "activity_archive_state_check" CHECK (("activity"."status" = 'archived' AND "activity"."archived_at" IS NOT NULL) OR ("activity"."status" <> 'archived' AND "activity"."archived_at" IS NULL AND "activity"."archived_by_user_id" IS NULL)),
	CONSTRAINT "activity_required_text_check" CHECK (char_length(btrim("activity"."title")) > 0 AND char_length(btrim("activity"."chair_name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_archived_by_user_id_user_id_fk" FOREIGN KEY ("archived_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_workspace_status_idx" ON "activity" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "activity_workspace_period_idx" ON "activity" USING btree ("workspace_id","period");--> statement-breakpoint
CREATE INDEX "activity_workspace_created_at_idx" ON "activity" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "activity_created_by_idx" ON "activity" USING btree ("created_by_user_id");