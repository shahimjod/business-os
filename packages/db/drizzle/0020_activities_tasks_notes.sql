DROP INDEX "activities_subject_idx";--> statement-breakpoint
ALTER TABLE "activities" ALTER COLUMN "body" SET DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "owner_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "due_date" date;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_task_owner_due_idx" ON "activities" USING btree ("tenant_id","owner_id","due_date","id") WHERE "activities"."kind" = 'task' and "activities"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "activities_task_due_idx" ON "activities" USING btree ("tenant_id","due_date","id") WHERE "activities"."kind" = 'task' and "activities"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "activities_tenant_owner_idx" ON "activities" USING btree ("tenant_id","owner_id");--> statement-breakpoint
CREATE INDEX "activities_tenant_created_idx" ON "activities" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "activities_subject_idx" ON "activities" USING btree ("tenant_id","subject_type","subject_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_kind_chk" CHECK ("activities"."kind" in ('note', 'task'));--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_subject_type_chk" CHECK ("activities"."subject_type" in ('company', 'person', 'deal'));--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_shape_chk" CHECK (("activities"."kind" = 'task' and "activities"."title" is not null and "activities"."due_date" is not null) or ("activities"."kind" <> 'task' and "activities"."title" is null and "activities"."due_date" is null and "activities"."completed_at" is null));--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_title_chk" CHECK (length("activities"."title") between 1 and 200);--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_body_chk" CHECK (jsonb_typeof("activities"."body") = 'object' and octet_length("activities"."body"::text) <= 40000);--> statement-breakpoint
-- activities already has forced RLS and the tenant_isolation policy (src/rls.sql, since 0000).
-- owner_id NOT NULL without a default fails loudly if any row exists: intended, no code wrote activities before 0020.
-- Archive only, never delete; the worker only reads (default privileges would grant both full DML).
REVOKE DELETE ON "activities" FROM orbit_app;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "activities" FROM orbit_worker;--> statement-breakpoint
-- Grants backfill for tenants created before the crm.note.* / crm.task.* permissions existed (copy of 0019_crm_deals).
-- New tenants get them from defaultRoleGrants() at signup. System "member" reads all and writes own notes and tasks; "viewer" reads;
-- owner/admin already hold "*". Idempotent (ON CONFLICT DO NOTHING).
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
      ('member', 'crm.note.read', 'all'), ('member', 'crm.note.create', 'own'), ('member', 'crm.note.update', 'own'), ('member', 'crm.note.archive', 'own'),
      ('member', 'crm.task.read', 'all'), ('member', 'crm.task.create', 'own'), ('member', 'crm.task.update', 'own'), ('member', 'crm.task.archive', 'own'),
      ('viewer', 'crm.note.read', 'all'), ('viewer', 'crm.task.read', 'all')
    ) AS g(role_key, permission, scope) ON g.role_key = r.key
    -- Explicit tenant filter: the identity_lookup policy lets orbit_owner read every tenant's roles.
    WHERE r.is_system AND r.tenant_id = t
    ON CONFLICT (tenant_id, role_id, permission) DO NOTHING;
  END LOOP;
  -- Later statements in the same migration transaction must not inherit the last tenant.
  PERFORM set_config('app.tenant_id', '', true);
END $$;
