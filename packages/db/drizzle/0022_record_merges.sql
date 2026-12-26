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
-- Last in the file, so that people is locked only for the build. Drop before create: DROP INDEX takes the exclusive lock at once.
-- The other order would first take a weaker lock and then wait for the exclusive one, a deadlock with any user saving a person.
DROP INDEX "people_tenant_email_idx";--> statement-breakpoint
CREATE INDEX "people_tenant_email_idx" ON "people" USING btree ("tenant_id","email");
