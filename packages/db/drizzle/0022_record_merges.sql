CREATE TABLE "record_merges" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"kept_id" uuid NOT NULL,
	"merged_id" uuid NOT NULL,
	"merged_by" text NOT NULL,
	"moved" jsonb NOT NULL,
	"filled" jsonb NOT NULL,
	"undone_at" timestamp with time zone,
	CONSTRAINT "record_merges_kind_chk" CHECK ("record_merges"."kind" in ('company', 'person')),
	CONSTRAINT "record_merges_distinct_chk" CHECK ("record_merges"."kept_id" <> "record_merges"."merged_id"),
	CONSTRAINT "record_merges_json_chk" CHECK (jsonb_typeof("record_merges"."moved") = 'object' and jsonb_typeof("record_merges"."filled") = 'object')
);
--> statement-breakpoint
ALTER TABLE "record_merges" ADD CONSTRAINT "record_merges_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_merges" ADD CONSTRAINT "record_merges_merged_by_user_id_fk" FOREIGN KEY ("merged_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "record_merges_active_uq" ON "record_merges" USING btree ("tenant_id","merged_id") WHERE "record_merges"."undone_at" is null;--> statement-breakpoint
ALTER TABLE "record_merges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "record_merges" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "record_merges" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- A merge is undone, never deleted; the worker only reads (default privileges would grant both full DML).
REVOKE DELETE ON "record_merges" FROM orbit_app;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "record_merges" FROM orbit_worker;--> statement-breakpoint
-- Hand-ordered, and last in the file: building the new index first blocks only writes to people. Dropping the old one takes an
-- exclusive lock until commit, so it must not come before the build.
CREATE INDEX "people_tenant_email_new_idx" ON "people" USING btree ("tenant_id","email");--> statement-breakpoint
DROP INDEX "people_tenant_email_idx";--> statement-breakpoint
ALTER INDEX "people_tenant_email_new_idx" RENAME TO "people_tenant_email_idx";
