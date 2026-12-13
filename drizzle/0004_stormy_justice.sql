CREATE TYPE "public"."task_status" AS ENUM('todo', 'in_progress', 'done', 'cancelled');--> statement-breakpoint
CREATE TABLE "activity_division" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"activity_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"coordinator_name" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_division_name_check" CHECK (char_length(btrim("activity_division"."name")) > 0)
);
--> statement-breakpoint
CREATE TABLE "activity_task" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"activity_id" text NOT NULL,
	"division_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"assignee_name" text NOT NULL,
	"assignee_user_id" text,
	"due_date" date NOT NULL,
	"status" "task_status" DEFAULT 'todo' NOT NULL,
	"completed_at" timestamp with time zone,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_task_required_text_check" CHECK (char_length(btrim("activity_task"."title")) > 0 AND char_length(btrim("activity_task"."assignee_name")) > 0),
	CONSTRAINT "activity_task_completion_state_check" CHECK (("activity_task"."status" = 'done' AND "activity_task"."completed_at" IS NOT NULL) OR ("activity_task"."status" <> 'done' AND "activity_task"."completed_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "activity_division" ADD CONSTRAINT "activity_division_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_division" ADD CONSTRAINT "activity_division_activity_id_activity_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activity"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_division" ADD CONSTRAINT "activity_division_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_task" ADD CONSTRAINT "activity_task_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_task" ADD CONSTRAINT "activity_task_activity_id_activity_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activity"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_task" ADD CONSTRAINT "activity_task_division_id_activity_division_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."activity_division"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_task" ADD CONSTRAINT "activity_task_assignee_user_id_user_id_fk" FOREIGN KEY ("assignee_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_task" ADD CONSTRAINT "activity_task_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "activity_division_activity_name_uidx" ON "activity_division" USING btree ("activity_id",lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "activity_division_workspace_activity_idx" ON "activity_division" USING btree ("workspace_id","activity_id");--> statement-breakpoint
CREATE INDEX "activity_division_created_by_idx" ON "activity_division" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "activity_task_activity_division_idx" ON "activity_task" USING btree ("activity_id","division_id");--> statement-breakpoint
CREATE INDEX "activity_task_workspace_status_due_idx" ON "activity_task" USING btree ("workspace_id","status","due_date");--> statement-breakpoint
CREATE INDEX "activity_task_activity_status_idx" ON "activity_task" USING btree ("activity_id","status");--> statement-breakpoint
CREATE INDEX "activity_task_created_by_idx" ON "activity_task" USING btree ("created_by_user_id");