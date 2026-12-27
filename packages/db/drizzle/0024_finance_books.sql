CREATE TABLE "finance_settings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"legal_name" text NOT NULL,
	"legal_name_ar" text,
	"country" char(2) NOT NULL,
	"address" jsonb NOT NULL,
	"address_ar" jsonb,
	"tax_number" text,
	"id_type" text,
	"id_number" text,
	"base_currency" char(3) NOT NULL,
	"fiscal_year_start_month" smallint NOT NULL,
	"lock_date" date,
	"payment_terms_days" integer NOT NULL,
	"invoice_prefix" text NOT NULL,
	"credit_note_prefix" text NOT NULL,
	"quote_prefix" text NOT NULL,
	CONSTRAINT "finance_settings_tenant_uq" UNIQUE("tenant_id"),
	CONSTRAINT "finance_settings_country_chk" CHECK ("finance_settings"."country" ~ '^[A-Z]{2}$'),
	CONSTRAINT "finance_settings_address_chk" CHECK (jsonb_typeof("finance_settings"."address") = 'object' and jsonb_typeof("finance_settings"."address_ar") = 'object'),
	CONSTRAINT "finance_settings_fiscal_month_chk" CHECK ("finance_settings"."fiscal_year_start_month" between 1 and 12),
	CONSTRAINT "finance_settings_payment_terms_chk" CHECK ("finance_settings"."payment_terms_days" between 0 and 365),
	CONSTRAINT "finance_settings_prefix_chk" CHECK ("finance_settings"."invoice_prefix" ~ '^[A-Z]{1,4}$' and "finance_settings"."credit_note_prefix" ~ '^[A-Z]{1,4}$' and "finance_settings"."quote_prefix" ~ '^[A-Z]{1,4}$'),
	CONSTRAINT "finance_settings_prefixes_differ_chk" CHECK ("finance_settings"."invoice_prefix" <> "finance_settings"."credit_note_prefix" and "finance_settings"."invoice_prefix" <> "finance_settings"."quote_prefix" and "finance_settings"."credit_note_prefix" <> "finance_settings"."quote_prefix")
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"entry_no" text NOT NULL,
	"entry_date" date NOT NULL,
	"currency" char(3) NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"reverses_entry_id" uuid,
	"memo" text,
	"created_by" text NOT NULL,
	"line_count" integer NOT NULL,
	"total" bigint NOT NULL,
	CONSTRAINT "journal_entries_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "journal_entries_tenant_entry_no_uq" UNIQUE("tenant_id","entry_no"),
	CONSTRAINT "journal_entries_tenant_source_uq" UNIQUE("tenant_id","source_type","source_id"),
	CONSTRAINT "journal_entries_tenant_reverses_uq" UNIQUE("tenant_id","reverses_entry_id"),
	CONSTRAINT "journal_entries_line_count_chk" CHECK ("journal_entries"."line_count" >= 2),
	CONSTRAINT "journal_entries_total_chk" CHECK ("journal_entries"."total" > 0),
	CONSTRAINT "journal_entries_memo_chk" CHECK (length("journal_entries"."memo") <= 500)
);
--> statement-breakpoint
CREATE TABLE "journal_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"amount" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"currency_amount" bigint NOT NULL,
	CONSTRAINT "journal_lines_tenant_entry_account_uq" UNIQUE("tenant_id","entry_id","account_id"),
	CONSTRAINT "journal_lines_amount_chk" CHECK ("journal_lines"."amount" <> 0)
);
--> statement-breakpoint
CREATE TABLE "ledger_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"name_ar" text,
	"type" text NOT NULL,
	"system_key" text,
	"is_payment_account" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ledger_accounts_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "ledger_accounts_tenant_code_uq" UNIQUE("tenant_id","code"),
	CONSTRAINT "ledger_accounts_tenant_system_key_uq" UNIQUE("tenant_id","system_key"),
	CONSTRAINT "ledger_accounts_code_chk" CHECK (length("ledger_accounts"."code") between 1 and 20),
	CONSTRAINT "ledger_accounts_name_chk" CHECK (length("ledger_accounts"."name") between 1 and 120 and length("ledger_accounts"."name_ar") between 1 and 120),
	CONSTRAINT "ledger_accounts_type_chk" CHECK ("ledger_accounts"."type" in ('asset','liability','equity','income','expense')),
	CONSTRAINT "ledger_accounts_payment_chk" CHECK ("ledger_accounts"."type" = 'asset' or not "ledger_accounts"."is_payment_account")
);
--> statement-breakpoint
CREATE TABLE "number_series" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"fiscal_year" smallint NOT NULL,
	"next_number" integer NOT NULL,
	CONSTRAINT "number_series_tenant_kind_year_uq" UNIQUE("tenant_id","kind","fiscal_year"),
	CONSTRAINT "number_series_kind_chk" CHECK ("number_series"."kind" in ('journal','invoice','credit_note','quote')),
	CONSTRAINT "number_series_year_chk" CHECK ("number_series"."fiscal_year" between 1000 and 9999),
	CONSTRAINT "number_series_next_chk" CHECK ("number_series"."next_number" >= 1)
);
--> statement-breakpoint
ALTER TABLE "tax_rates" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "tax_rates" ADD COLUMN "exemption_code" text;--> statement-breakpoint
ALTER TABLE "finance_settings" ADD CONSTRAINT "finance_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_settings" ADD CONSTRAINT "finance_settings_base_currency_currencies_code_fk" FOREIGN KEY ("base_currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_tenant_reverses_fk" FOREIGN KEY ("tenant_id","reverses_entry_id") REFERENCES "public"."journal_entries"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_tenant_entry_fk" FOREIGN KEY ("tenant_id","entry_id") REFERENCES "public"."journal_entries"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_tenant_account_fk" FOREIGN KEY ("tenant_id","account_id") REFERENCES "public"."ledger_accounts"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "number_series" ADD CONSTRAINT "number_series_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "journal_entries_tenant_date_idx" ON "journal_entries" USING btree ("tenant_id","entry_date","id");--> statement-breakpoint
CREATE INDEX "journal_lines_tenant_account_idx" ON "journal_lines" USING btree ("tenant_id","account_id");--> statement-breakpoint
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_tenant_id_id_uq" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_category_chk" CHECK ("tax_rates"."category" in ('standard','zero','exempt','out_of_scope'));--> statement-breakpoint
-- Same policy as src/rls.sql (which re-applies it idempotently after every migrate).
ALTER TABLE "finance_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "finance_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "finance_settings" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "ledger_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ledger_accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "ledger_accounts" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "journal_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "journal_entries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "journal_entries" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "journal_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "journal_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "journal_lines" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "number_series" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "number_series" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "number_series" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- Default privileges would grant both roles full DML. The worker only reads; the app never deletes, and cannot change what is posted
-- or the columns that are not listed here.
REVOKE ALL ON "finance_settings", "ledger_accounts", "journal_entries", "journal_lines", "number_series" FROM orbit_app, orbit_worker;--> statement-breakpoint
GRANT SELECT ON "finance_settings", "ledger_accounts", "journal_entries", "journal_lines", "number_series" TO orbit_worker;--> statement-breakpoint
GRANT SELECT, INSERT ON "finance_settings", "ledger_accounts", "journal_entries", "journal_lines", "number_series" TO orbit_app;--> statement-breakpoint
GRANT UPDATE ("legal_name", "legal_name_ar", "country", "address", "address_ar", "tax_number", "id_type", "id_number", "lock_date", "payment_terms_days", "invoice_prefix", "credit_note_prefix", "quote_prefix", "updated_at") ON "finance_settings" TO orbit_app;--> statement-breakpoint
GRANT UPDATE ("code", "name", "name_ar", "archived_at", "updated_at") ON "ledger_accounts" TO orbit_app;--> statement-breakpoint
GRANT UPDATE ("next_number", "updated_at") ON "number_series" TO orbit_app;--> statement-breakpoint
-- An entry balances: its lines add up to 0, are as many as line_count, and their positive amounts add up to total. Checked at commit.
-- Runs with the caller's rights, so RLS applies: it sets the tenant of the changed row itself, because the setting may have changed since.
-- orbit_owner can delete an entry together with its lines, alone or with its whole tenant: on DELETE an entry that is not found is fine.
-- On INSERT and UPDATE it is refused.
CREATE FUNCTION public.check_journal_balance() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_before text := current_setting('app.tenant_id', true);
  v_row jsonb;
  v_tenant uuid;
  v_entry uuid;
  v_ok boolean;
BEGIN
  FOREACH v_row IN ARRAY ARRAY[to_jsonb(OLD), to_jsonb(NEW)] LOOP
    CONTINUE WHEN v_row IS NULL;
    v_tenant := (v_row->>'tenant_id')::uuid;
    v_entry := coalesce(v_row->>'entry_id', v_row->>'id')::uuid; -- a line or the entry itself
    PERFORM set_config('app.tenant_id', v_tenant::text, true);
    SELECT count(l.id) = e.line_count
       AND coalesce(sum(l.amount), 0) = 0
       AND coalesce(sum(l.amount) FILTER (WHERE l.amount > 0), 0) = e.total
    INTO v_ok
    FROM public.journal_entries e
    LEFT JOIN public.journal_lines l ON l.tenant_id = e.tenant_id AND l.entry_id = e.id
    WHERE e.tenant_id = v_tenant AND e.id = v_entry
    GROUP BY e.id, e.line_count, e.total;
    IF v_ok IS NOT TRUE AND NOT (v_ok IS NULL AND TG_OP = 'DELETE') THEN
      RAISE EXCEPTION 'journal entry % does not balance', v_entry USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  PERFORM set_config('app.tenant_id', coalesce(v_before, ''), true);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER journal_balance AFTER INSERT OR UPDATE OR DELETE ON "journal_entries"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_journal_balance();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER journal_balance AFTER INSERT OR UPDATE OR DELETE ON "journal_lines"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_journal_balance();
--> statement-breakpoint
-- Accountant role for tenants created before it existed (as 0019). New tenants get it at signup. A copy of defaultRoleGrants('accountant').
-- roles has no unique key on (tenant_id, key), hence NOT EXISTS; idempotent. Explicit tenant filters, because the identity_lookup policy
-- lets orbit_owner read every tenant's roles. Each tenant is handled under its own app.tenant_id: FORCED RLS binds orbit_owner.
DO $$
DECLARE t uuid;
BEGIN
  FOR t IN SELECT id FROM tenants LOOP
    PERFORM set_config('app.tenant_id', t::text, true);
    INSERT INTO roles (id, tenant_id, name, key, is_system)
    SELECT gen_random_uuid(), t, 'Accountant', 'accountant', true
    WHERE NOT EXISTS (SELECT 1 FROM roles r WHERE r.tenant_id = t AND r.key = 'accountant' AND r.is_system);
    INSERT INTO role_permissions (id, tenant_id, role_id, permission, scope)
    SELECT gen_random_uuid(), r.tenant_id, r.id, g.permission, g.scope
    FROM roles r
    CROSS JOIN (VALUES
      ('org.settings.read', 'all'), ('org.member.read', 'all'), ('org.audit.read', 'all'), ('directory.company.read', 'all'),
      ('directory.person.read', 'all'), ('crm.deal.read', 'all'), ('crm.note.read', 'all'), ('crm.task.read', 'all'),
      ('directory.company.create', 'own'), ('directory.company.update', 'own'), ('directory.company.archive', 'own'),
      ('directory.person.create', 'own'), ('directory.person.update', 'own'), ('directory.person.archive', 'own'),
      ('crm.deal.create', 'own'), ('crm.deal.update', 'own'), ('crm.deal.archive', 'own'),
      ('crm.note.create', 'own'), ('crm.note.update', 'own'), ('crm.note.archive', 'own'),
      ('crm.task.create', 'own'), ('crm.task.update', 'own'), ('crm.task.archive', 'own'),
      ('finance.*', 'all'), ('org.tax.manage', 'all')
    ) AS g(permission, scope)
    WHERE r.tenant_id = t AND r.key = 'accountant' AND r.is_system
    ON CONFLICT (tenant_id, role_id, permission) DO NOTHING;
  END LOOP;
  -- Later statements in the same migration transaction must not inherit the last tenant.
  PERFORM set_config('app.tenant_id', '', true);
END $$;
