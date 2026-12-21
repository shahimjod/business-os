CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"archived_at" timestamp with time zone,
	"name" text NOT NULL,
	"name_key" text GENERATED ALWAYS AS (lower(name)) STORED,
	"pipeline_id" uuid NOT NULL,
	"stage_id" uuid NOT NULL,
	"amount" bigint DEFAULT 0 NOT NULL,
	"currency" char(3) NOT NULL,
	"company_id" uuid,
	"person_id" uuid,
	"expected_close_date" date,
	"status" text DEFAULT 'open' NOT NULL,
	"closed_at" timestamp with time zone,
	"lost_reason" text,
	CONSTRAINT "deals_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "deals_name_chk" CHECK (length("deals"."name") between 1 and 200),
	CONSTRAINT "deals_amount_chk" CHECK ("deals"."amount" >= 0 and "deals"."amount" < 1000000000000000),
	CONSTRAINT "deals_status_chk" CHECK ("deals"."status" in ('open','won','lost')),
	CONSTRAINT "deals_lost_reason_chk" CHECK (length("deals"."lost_reason") <= 500),
	CONSTRAINT "deals_closed_consistent" CHECK (("deals"."status" = 'open') = ("deals"."closed_at" is null) and ("deals"."status" = 'lost' or "deals"."lost_reason" is null))
);
--> statement-breakpoint
CREATE TABLE "pipeline_stages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"pipeline_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"probability_bps" smallint NOT NULL,
	"kind" text NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "pipeline_stages_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "pipeline_stages_tenant_pipeline_id_uq" UNIQUE("tenant_id","pipeline_id","id"),
	CONSTRAINT "pipeline_stages_name_chk" CHECK (length("pipeline_stages"."name") between 1 and 60),
	CONSTRAINT "pipeline_stages_probability_chk" CHECK ("pipeline_stages"."probability_bps" between 0 and 10000),
	CONSTRAINT "pipeline_stages_kind_chk" CHECK ("pipeline_stages"."kind" in ('open','won','lost'))
);
--> statement-breakpoint
CREATE TABLE "pipelines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "pipelines_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "pipelines_name_chk" CHECK (length("pipelines"."name") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_tenant_stage_fk" FOREIGN KEY ("tenant_id","pipeline_id","stage_id") REFERENCES "public"."pipeline_stages"("tenant_id","pipeline_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Hand-edited (as 0013): SET NULL (<col>) keeps tenant_id; drizzle only emits plain SET NULL.
ALTER TABLE "deals" ADD CONSTRAINT "deals_tenant_company_fk" FOREIGN KEY ("tenant_id","company_id") REFERENCES "public"."companies"("tenant_id","id") ON DELETE SET NULL ("company_id") ON UPDATE no action;--> statement-breakpoint
-- Hand-written: people had no UNIQUE (tenant_id, id) yet; it is the target of the composite person FK below.
-- Not in schema/directory.ts or the 0019 snapshot (lane file scope); add both together, or drizzle-kit re-emits it.
ALTER TABLE "people" ADD CONSTRAINT "people_tenant_id_id_uq" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_tenant_person_fk" FOREIGN KEY ("tenant_id","person_id") REFERENCES "public"."people"("tenant_id","id") ON DELETE SET NULL ("person_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pipeline_stages" ADD CONSTRAINT "pipeline_stages_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pipeline_stages" ADD CONSTRAINT "pipeline_stages_tenant_pipeline_fk" FOREIGN KEY ("tenant_id","pipeline_id") REFERENCES "public"."pipelines"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pipelines" ADD CONSTRAINT "pipelines_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deals_tenant_name_key_idx" ON "deals" USING btree ("tenant_id","name_key","id");--> statement-breakpoint
CREATE INDEX "deals_tenant_created_idx" ON "deals" USING btree ("tenant_id","created_at","id");--> statement-breakpoint
CREATE INDEX "deals_tenant_owner_idx" ON "deals" USING btree ("tenant_id","owner_id");--> statement-breakpoint
CREATE INDEX "deals_tenant_company_idx" ON "deals" USING btree ("tenant_id","company_id");--> statement-breakpoint
CREATE INDEX "deals_tenant_person_idx" ON "deals" USING btree ("tenant_id","person_id");--> statement-breakpoint
CREATE INDEX "deals_board_idx" ON "deals" USING btree ("tenant_id","pipeline_id","stage_id","updated_at","id");--> statement-breakpoint
CREATE INDEX "pipeline_stages_tenant_pipeline_position_idx" ON "pipeline_stages" USING btree ("tenant_id","pipeline_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "pipelines_tenant_name_uq" ON "pipelines" USING btree ("tenant_id",lower("name")) WHERE "pipelines"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "pipelines_tenant_default_uq" ON "pipelines" USING btree ("tenant_id") WHERE "pipelines"."is_default";--> statement-breakpoint
-- Same policy as src/rls.sql (which re-applies it idempotently after every migrate).
ALTER TABLE "pipelines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pipelines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "pipelines" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "pipeline_stages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pipeline_stages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "pipeline_stages" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "deals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "deals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "deals" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- Archive only, never delete; the worker only reads (default privileges would grant both full DML).
REVOKE DELETE ON "pipelines", "pipeline_stages", "deals" FROM orbit_app;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "pipelines", "pipeline_stages", "deals" FROM orbit_worker;--> statement-breakpoint
-- Grants backfill for tenants created before the crm.* permissions existed (copy of 0014_directory_grants).
-- New tenants get them from defaultRoleGrants() at signup. System "member" reads all and writes own deals; "viewer" reads;
-- owner/admin already hold "*" (crm.pipeline.manage is not member-writable). Idempotent (ON CONFLICT DO NOTHING).
-- role_permissions has FORCED RLS and orbit_owner does not bypass it, so each tenant is handled under its own app.tenant_id.
DO $$
DECLARE t uuid;
BEGIN
  FOR t IN SELECT id FROM tenants LOOP
    PERFORM set_config('app.tenant_id', t::text, true);
    INSERT INTO role_permissions (id, tenant_id, role_id, permission, scope)
    SELECT gen_random_uuid(), r.tenant_id, r.id, g.permission, g.scope
    FROM roles r
    JOIN (VALUES
      ('member', 'crm.deal.read', 'all'), ('member', 'crm.deal.create', 'own'), ('member', 'crm.deal.update', 'own'), ('member', 'crm.deal.archive', 'own'),
      ('viewer', 'crm.deal.read', 'all')
    ) AS g(role_key, permission, scope) ON g.role_key = r.key
    -- Explicit tenant filter: the identity_lookup policy lets orbit_owner read every tenant's roles.
    WHERE r.is_system AND r.tenant_id = t
    ON CONFLICT (tenant_id, role_id, permission) DO NOTHING;
  END LOOP;
  -- Later statements in the same migration transaction must not inherit the last tenant.
  PERFORM set_config('app.tenant_id', '', true);
END $$;
