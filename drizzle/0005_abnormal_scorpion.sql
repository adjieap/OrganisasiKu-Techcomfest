CREATE TYPE "public"."document_category" AS ENUM('proposal', 'surat', 'notulen', 'lpj');--> statement-breakpoint
CREATE TYPE "public"."document_visibility" AS ENUM('all_committee', 'internal_only', 'admin_only');--> statement-breakpoint
CREATE TABLE "activity_document" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"activity_id" text NOT NULL,
	"title" text NOT NULL,
	"category" "document_category" NOT NULL,
	"external_url" text NOT NULL,
	"visibility" "document_visibility" DEFAULT 'all_committee' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_document_title_check" CHECK (char_length(btrim("activity_document"."title")) > 0),
	CONSTRAINT "activity_document_url_scheme_check" CHECK ("activity_document"."external_url" ~* '^https?://')
);
--> statement-breakpoint
ALTER TABLE "activity_document" ADD CONSTRAINT "activity_document_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_document" ADD CONSTRAINT "activity_document_activity_id_activity_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activity"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_document" ADD CONSTRAINT "activity_document_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_document_workspace_activity_idx" ON "activity_document" USING btree ("workspace_id","activity_id");--> statement-breakpoint
CREATE INDEX "activity_document_workspace_category_idx" ON "activity_document" USING btree ("workspace_id","category");--> statement-breakpoint
CREATE INDEX "activity_document_workspace_visibility_idx" ON "activity_document" USING btree ("workspace_id","visibility");--> statement-breakpoint
CREATE INDEX "activity_document_created_by_idx" ON "activity_document" USING btree ("created_by_user_id");