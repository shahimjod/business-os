ALTER TABLE "field_definitions" ADD COLUMN "help_text" text;--> statement-breakpoint
ALTER TABLE "field_definitions" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "field_definitions" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "field_definitions" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- Hand-edited: definitions are archived, never deleted; the worker only reads (default privileges would grant both full DML).
-- RLS on field_definitions is already enabled and forced (src/rls.sql).
REVOKE DELETE ON "field_definitions" FROM orbit_app;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "field_definitions" FROM orbit_worker;
