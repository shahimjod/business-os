CREATE TABLE "customer_billing_profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"company_id" uuid,
	"person_id" uuid,
	"name_ar" text,
	"tax_number" text,
	"id_type" text,
	"id_number" text,
	"email" text,
	"address" jsonb,
	"address_ar" jsonb,
	"payment_terms_days" integer,
	CONSTRAINT "customer_billing_profiles_tenant_company_uq" UNIQUE("tenant_id","company_id"),
	CONSTRAINT "customer_billing_profiles_tenant_person_uq" UNIQUE("tenant_id","person_id"),
	CONSTRAINT "customer_billing_profiles_customer_chk" CHECK (num_nonnulls("customer_billing_profiles"."company_id", "customer_billing_profiles"."person_id") = 1),
	CONSTRAINT "customer_billing_profiles_address_chk" CHECK (jsonb_typeof("customer_billing_profiles"."address") = 'object' and jsonb_typeof("customer_billing_profiles"."address_ar") = 'object'),
	CONSTRAINT "customer_billing_profiles_payment_terms_chk" CHECK ("customer_billing_profiles"."payment_terms_days" between 0 and 365)
);
--> statement-breakpoint
CREATE TABLE "payment_allocations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	CONSTRAINT "payment_allocations_tenant_payment_document_uq" UNIQUE("tenant_id","payment_id","document_id"),
	CONSTRAINT "payment_allocations_amount_chk" CHECK ("payment_allocations"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"request_id" uuid,
	"payment_date" date NOT NULL,
	"amount" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"account_id" uuid NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"reversed_at" timestamp with time zone,
	CONSTRAINT "payments_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "payments_tenant_request_uq" UNIQUE("tenant_id","request_id"),
	CONSTRAINT "payments_kind_chk" CHECK ("payments"."kind" in ('payment','refund')),
	CONSTRAINT "payments_method_chk" CHECK ("payments"."method" in ('bank_transfer','cash','card','other','withholding')),
	CONSTRAINT "payments_amount_chk" CHECK ("payments"."amount" > 0),
	CONSTRAINT "payments_request_chk" CHECK ("payments"."request_id" is not null or "payments"."method" = 'withholding')
);
--> statement-breakpoint
CREATE TABLE "sales_document_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"description" text NOT NULL,
	"description_ar" text,
	"quantity" numeric(18, 6) NOT NULL,
	"unit" text,
	"item_code" text,
	"unit_price" bigint NOT NULL,
	"account_id" uuid NOT NULL,
	"net" bigint NOT NULL,
	"original_line_id" uuid,
	"tax_rate_id" uuid,
	"tax_name" text,
	"tax_rate_bps" integer,
	"tax_category" text,
	"tax_exemption_code" text,
	"tax_reverse_charge" boolean DEFAULT false NOT NULL,
	CONSTRAINT "sales_document_lines_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "sales_document_lines_amounts_chk" CHECK ("sales_document_lines"."quantity" > 0 and "sales_document_lines"."quantity" <> 'NaN' and "sales_document_lines"."unit_price" >= 0 and "sales_document_lines"."net" >= 0 and "sales_document_lines"."tax_rate_bps" >= 0),
	CONSTRAINT "sales_document_lines_unit_chk" CHECK (length("sales_document_lines"."unit") between 1 and 8),
	CONSTRAINT "sales_document_lines_item_code_chk" CHECK ("sales_document_lines"."item_code" ~ '^[A-Z0-9]{2,20}$'),
	CONSTRAINT "sales_document_lines_tax_category_chk" CHECK ("sales_document_lines"."tax_category" in ('standard','zero','exempt','out_of_scope'))
);
--> statement-breakpoint
CREATE TABLE "sales_document_taxes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"category" text,
	"rate_bps" integer NOT NULL,
	"exemption_code" text,
	"reverse_charge" boolean DEFAULT false NOT NULL,
	"taxable" bigint NOT NULL,
	"tax" bigint NOT NULL,
	CONSTRAINT "sales_document_taxes_tenant_key_uq" UNIQUE NULLS NOT DISTINCT("tenant_id","document_id","category","rate_bps","exemption_code","reverse_charge"),
	CONSTRAINT "sales_document_taxes_category_chk" CHECK ("sales_document_taxes"."category" in ('standard','zero','exempt','out_of_scope')),
	CONSTRAINT "sales_document_taxes_amounts_chk" CHECK ("sales_document_taxes"."rate_bps" >= 0 and "sales_document_taxes"."taxable" >= 0 and "sales_document_taxes"."tax" >= 0),
	CONSTRAINT "sales_document_taxes_reverse_charge_chk" CHECK (not "sales_document_taxes"."reverse_charge" or "sales_document_taxes"."tax" = 0)
);
--> statement-breakpoint
CREATE TABLE "sales_documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"type" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"number" text,
	"company_id" uuid,
	"person_id" uuid,
	"original_id" uuid,
	"quote_id" uuid,
	"reason" text,
	"deal_id" uuid,
	"issue_date" date,
	"issued_at" timestamp with time zone,
	"supply_date" date,
	"due_date" date,
	"valid_until" date,
	"currency" char(3) NOT NULL,
	"net" bigint DEFAULT 0 NOT NULL,
	"tax" bigint DEFAULT 0 NOT NULL,
	"total" bigint DEFAULT 0 NOT NULL,
	"rounding" bigint DEFAULT 0 NOT NULL,
	"balance_due" bigint,
	"place_of_supply" text,
	"supply_type" text DEFAULT 'domestic' NOT NULL,
	"tax_split" boolean DEFAULT false NOT NULL,
	"delivery_address" jsonb,
	"seller" jsonb,
	"customer" jsonb,
	"notes" text,
	"terms" text,
	"archived_at" timestamp with time zone,
	CONSTRAINT "sales_documents_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "sales_documents_tenant_number_uq" UNIQUE("tenant_id","number"),
	CONSTRAINT "sales_documents_tenant_quote_uq" UNIQUE("tenant_id","quote_id"),
	CONSTRAINT "sales_documents_type_chk" CHECK ("sales_documents"."type" in ('invoice','credit_note','debit_note','quote')),
	CONSTRAINT "sales_documents_status_chk" CHECK (case when "sales_documents"."type" = 'quote' then "sales_documents"."status" in ('draft','sent','accepted','declined') else "sales_documents"."status" in ('draft','issued') end),
	CONSTRAINT "sales_documents_number_chk" CHECK ("sales_documents"."number" ~ '^[A-Z0-9/-]{1,16}$'),
	CONSTRAINT "sales_documents_customer_chk" CHECK (num_nonnulls("sales_documents"."company_id", "sales_documents"."person_id") = 1 or ("sales_documents"."status" = 'draft' and num_nonnulls("sales_documents"."company_id", "sales_documents"."person_id") = 0)),
	CONSTRAINT "sales_documents_original_chk" CHECK (("sales_documents"."type" in ('credit_note','debit_note')) = ("sales_documents"."original_id" is not null)),
	CONSTRAINT "sales_documents_reason_chk" CHECK ("sales_documents"."type" not in ('credit_note','debit_note') or coalesce("sales_documents"."reason", '') ~ '[^[:space:]]'),
	CONSTRAINT "sales_documents_quote_chk" CHECK ("sales_documents"."quote_id" is null or "sales_documents"."type" = 'invoice'),
	CONSTRAINT "sales_documents_total_chk" CHECK ("sales_documents"."total" = "sales_documents"."net" + "sales_documents"."tax" and "sales_documents"."net" >= 0 and "sales_documents"."tax" >= 0),
	CONSTRAINT "sales_documents_balance_chk" CHECK (("sales_documents"."balance_due" is not null) = ("sales_documents"."status" = 'issued' and "sales_documents"."type" in ('invoice','debit_note'))),
	CONSTRAINT "sales_documents_issued_chk" CHECK ("sales_documents"."status" <> 'issued' or num_nulls("sales_documents"."number", "sales_documents"."issue_date", "sales_documents"."issued_at", "sales_documents"."seller", "sales_documents"."customer") = 0),
	CONSTRAINT "sales_documents_draft_chk" CHECK (case when "sales_documents"."status" = 'draft' then "sales_documents"."number" is null else "sales_documents"."archived_at" is null end),
	CONSTRAINT "sales_documents_supply_chk" CHECK ("sales_documents"."supply_type" in ('domestic','export','sez') and "sales_documents"."place_of_supply" ~ '^[A-Z0-9]{2,6}$'),
	CONSTRAINT "sales_documents_split_chk" CHECK (not "sales_documents"."tax_split" or ("sales_documents"."place_of_supply" is not null and "sales_documents"."supply_type" = 'domestic')),
	CONSTRAINT "sales_documents_json_chk" CHECK (jsonb_typeof("sales_documents"."seller") = 'object' and jsonb_typeof("sales_documents"."customer") = 'object' and jsonb_typeof("sales_documents"."delivery_address") = 'object')
);
--> statement-breakpoint
ALTER TABLE "number_series" DROP CONSTRAINT "number_series_kind_chk";--> statement-breakpoint
-- Hand-edited: added empty, filled per tenant, then NOT NULL.
ALTER TABLE "finance_settings" ADD COLUMN "debit_note_prefix" text;--> statement-breakpoint
-- Books from before 0025 get the first free one of four, so that it differs from the other three. Each tenant is handled under its own
-- app.tenant_id: FORCED RLS binds orbit_owner.
DO $$
DECLARE t uuid;
BEGIN
  FOR t IN SELECT id FROM tenants LOOP
    PERFORM set_config('app.tenant_id', t::text, true);
    UPDATE finance_settings s SET debit_note_prefix = (
      SELECT c.prefix FROM unnest(ARRAY['DN', 'DBN', 'DEB', 'DNT']) WITH ORDINALITY AS c(prefix, position)
      WHERE c.prefix NOT IN (s.invoice_prefix, s.credit_note_prefix, s.quote_prefix) ORDER BY c.position LIMIT 1)
    WHERE s.tenant_id = t;
  END LOOP;
  -- Later statements in the same migration transaction must not inherit the last tenant.
  PERFORM set_config('app.tenant_id', '', true);
END $$;
--> statement-breakpoint
ALTER TABLE "finance_settings" ALTER COLUMN "debit_note_prefix" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "finance_settings" ADD COLUMN "einvoice_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "finance_settings" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "finance_settings" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "customer_billing_profiles" ADD CONSTRAINT "customer_billing_profiles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_billing_profiles" ADD CONSTRAINT "customer_billing_profiles_tenant_company_fk" FOREIGN KEY ("tenant_id","company_id") REFERENCES "public"."companies"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_billing_profiles" ADD CONSTRAINT "customer_billing_profiles_tenant_person_fk" FOREIGN KEY ("tenant_id","person_id") REFERENCES "public"."people"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_tenant_payment_fk" FOREIGN KEY ("tenant_id","payment_id") REFERENCES "public"."payments"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_tenant_document_fk" FOREIGN KEY ("tenant_id","document_id") REFERENCES "public"."sales_documents"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_account_fk" FOREIGN KEY ("tenant_id","account_id") REFERENCES "public"."ledger_accounts"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_document_lines" ADD CONSTRAINT "sales_document_lines_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_document_lines" ADD CONSTRAINT "sales_document_lines_tenant_document_fk" FOREIGN KEY ("tenant_id","document_id") REFERENCES "public"."sales_documents"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_document_lines" ADD CONSTRAINT "sales_document_lines_tenant_account_fk" FOREIGN KEY ("tenant_id","account_id") REFERENCES "public"."ledger_accounts"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_document_lines" ADD CONSTRAINT "sales_document_lines_tenant_original_fk" FOREIGN KEY ("tenant_id","original_line_id") REFERENCES "public"."sales_document_lines"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_document_lines" ADD CONSTRAINT "sales_document_lines_tenant_tax_rate_fk" FOREIGN KEY ("tenant_id","tax_rate_id") REFERENCES "public"."tax_rates"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_document_taxes" ADD CONSTRAINT "sales_document_taxes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_document_taxes" ADD CONSTRAINT "sales_document_taxes_tenant_document_fk" FOREIGN KEY ("tenant_id","document_id") REFERENCES "public"."sales_documents"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_currency_currencies_code_fk" FOREIGN KEY ("currency") REFERENCES "public"."currencies"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_tenant_company_fk" FOREIGN KEY ("tenant_id","company_id") REFERENCES "public"."companies"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_tenant_person_fk" FOREIGN KEY ("tenant_id","person_id") REFERENCES "public"."people"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_tenant_original_fk" FOREIGN KEY ("tenant_id","original_id") REFERENCES "public"."sales_documents"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_tenant_quote_fk" FOREIGN KEY ("tenant_id","quote_id") REFERENCES "public"."sales_documents"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_tenant_deal_fk" FOREIGN KEY ("tenant_id","deal_id") REFERENCES "public"."deals"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_allocations_tenant_document_idx" ON "payment_allocations" USING btree ("tenant_id","document_id");--> statement-breakpoint
CREATE INDEX "payments_tenant_date_idx" ON "payments" USING btree ("tenant_id","payment_date","id");--> statement-breakpoint
CREATE INDEX "payments_tenant_account_idx" ON "payments" USING btree ("tenant_id","account_id");--> statement-breakpoint
CREATE INDEX "sales_document_lines_tenant_document_idx" ON "sales_document_lines" USING btree ("tenant_id","document_id","position");--> statement-breakpoint
CREATE INDEX "sales_document_lines_tenant_account_idx" ON "sales_document_lines" USING btree ("tenant_id","account_id");--> statement-breakpoint
CREATE INDEX "sales_document_lines_tenant_original_idx" ON "sales_document_lines" USING btree ("tenant_id","original_line_id");--> statement-breakpoint
CREATE INDEX "sales_document_lines_tenant_tax_rate_idx" ON "sales_document_lines" USING btree ("tenant_id","tax_rate_id");--> statement-breakpoint
CREATE INDEX "sales_documents_tenant_type_date_idx" ON "sales_documents" USING btree ("tenant_id","type","issue_date","id");--> statement-breakpoint
CREATE INDEX "sales_documents_tenant_company_idx" ON "sales_documents" USING btree ("tenant_id","company_id");--> statement-breakpoint
CREATE INDEX "sales_documents_tenant_person_idx" ON "sales_documents" USING btree ("tenant_id","person_id");--> statement-breakpoint
CREATE INDEX "sales_documents_tenant_original_idx" ON "sales_documents" USING btree ("tenant_id","original_id");--> statement-breakpoint
CREATE INDEX "sales_documents_tenant_deal_idx" ON "sales_documents" USING btree ("tenant_id","deal_id");--> statement-breakpoint
CREATE INDEX "sales_documents_tenant_open_idx" ON "sales_documents" USING btree ("tenant_id","due_date","id") WHERE "sales_documents"."balance_due" <> 0;--> statement-breakpoint
ALTER TABLE "finance_settings" DROP CONSTRAINT "finance_settings_prefix_chk";--> statement-breakpoint
ALTER TABLE "finance_settings" DROP CONSTRAINT "finance_settings_prefixes_differ_chk";--> statement-breakpoint
ALTER TABLE "finance_settings" ADD CONSTRAINT "finance_settings_prefix_chk" CHECK ("finance_settings"."invoice_prefix" ~ '^[A-Z]{1,4}$' and "finance_settings"."credit_note_prefix" ~ '^[A-Z]{1,4}$' and "finance_settings"."quote_prefix" ~ '^[A-Z]{1,4}$' and "finance_settings"."debit_note_prefix" ~ '^[A-Z]{1,4}$');--> statement-breakpoint
ALTER TABLE "finance_settings" ADD CONSTRAINT "finance_settings_prefixes_differ_chk" CHECK ("finance_settings"."invoice_prefix" <> "finance_settings"."credit_note_prefix" and "finance_settings"."invoice_prefix" <> "finance_settings"."quote_prefix" and "finance_settings"."credit_note_prefix" <> "finance_settings"."quote_prefix" and "finance_settings"."debit_note_prefix" not in ("finance_settings"."invoice_prefix", "finance_settings"."credit_note_prefix", "finance_settings"."quote_prefix"));--> statement-breakpoint
ALTER TABLE "number_series" ADD CONSTRAINT "number_series_kind_chk" CHECK ("number_series"."kind" in ('journal','invoice','credit_note','debit_note','quote'));--> statement-breakpoint
-- Same policy as src/rls.sql (which re-applies it idempotently after every migrate).
ALTER TABLE "customer_billing_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "customer_billing_profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "customer_billing_profiles" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "sales_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales_documents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "sales_documents" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "sales_document_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales_document_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "sales_document_lines" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "sales_document_taxes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales_document_taxes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "sales_document_taxes" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "payments" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "payment_allocations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment_allocations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "payment_allocations" USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- Default privileges would grant both roles full DML. The worker only reads. The app deletes only lines and tax rows, of drafts (trigger below).
REVOKE ALL ON "customer_billing_profiles", "sales_documents", "sales_document_lines", "sales_document_taxes", "payments", "payment_allocations" FROM orbit_app, orbit_worker;--> statement-breakpoint
GRANT SELECT ON "customer_billing_profiles", "sales_documents", "sales_document_lines", "sales_document_taxes", "payments", "payment_allocations" TO orbit_worker;--> statement-breakpoint
GRANT SELECT, INSERT ON "customer_billing_profiles", "sales_documents", "sales_document_lines", "sales_document_taxes", "payments", "payment_allocations" TO orbit_app;--> statement-breakpoint
GRANT UPDATE ON "customer_billing_profiles", "sales_documents", "sales_document_lines", "sales_document_taxes" TO orbit_app;--> statement-breakpoint
GRANT DELETE ON "sales_document_lines", "sales_document_taxes" TO orbit_app;--> statement-breakpoint
GRANT UPDATE ("reversed_at") ON "payments" TO orbit_app;--> statement-breakpoint
GRANT UPDATE ("debit_note_prefix", "einvoice_required", "phone", "email") ON "finance_settings" TO orbit_app;--> statement-breakpoint
-- An issued invoice, credit note or debit note never changes, except balance_due and updated_at. It becomes issued only by an update of a
-- draft, which is checked here. Only these types can have the status "issued" (sales_documents_status_chk), so quotes are not frozen.
-- Runs with the caller's rights, so RLS applies: a row the caller may write is in the tenant of app.tenant_id, and so is its original.
CREATE FUNCTION public.check_sales_document() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'issued' THEN
      RAISE EXCEPTION 'document % must be inserted as a draft', NEW.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'issued' THEN
    IF to_jsonb(NEW) - 'balance_due' - 'updated_at' <> to_jsonb(OLD) - 'balance_due' - 'updated_at' THEN
      RAISE EXCEPTION 'document % is issued', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.tenant_id, NEW.type, NEW.original_id) IS DISTINCT FROM (OLD.tenant_id, OLD.type, OLD.original_id) THEN
    RAISE EXCEPTION 'tenant, type and original of document % never change', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status <> 'issued' THEN
    RETURN NEW;
  END IF;
  IF NEW.tax_split AND (NEW.tax % 2 <> 0 OR EXISTS (
    SELECT 1 FROM public.sales_document_taxes x WHERE x.tenant_id = NEW.tenant_id AND x.document_id = NEW.id AND x.tax % 2 <> 0))
  THEN
    RAISE EXCEPTION 'the tax of document % cannot be split into two equal halves', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.original_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sales_documents o
    WHERE o.tenant_id = NEW.tenant_id AND o.id = NEW.original_id AND o.status = 'issued'
      AND (o.type = 'invoice' OR (o.type = 'debit_note' AND NEW.type = 'credit_note'))
      AND (o.company_id, o.person_id, o.currency, o.supply_type, o.place_of_supply, o.tax_split)
        IS NOT DISTINCT FROM (NEW.company_id, NEW.person_id, NEW.currency, NEW.supply_type, NEW.place_of_supply, NEW.tax_split))
  THEN
    RAISE EXCEPTION 'document % does not fit its original', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER sales_document_rules BEFORE INSERT OR UPDATE ON "sales_documents" FOR EACH ROW EXECUTE FUNCTION public.check_sales_document();
--> statement-breakpoint
-- Lines and tax rows of an issued document never change. FOR SHARE waits for a running issue and then sees its result, and the other way
-- round an issue waits for a running change. The document of an existing row must be visible, because RLS does not check a deleted row again.
-- The document of a new row may be missing here: the foreign key and RLS refuse it after this trigger.
-- orbit_owner may delete them, else it could not delete a tenant.
CREATE FUNCTION public.check_sales_document_part() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_row jsonb;
  v_status text;
BEGIN
  IF TG_OP = 'DELETE' AND current_user = 'orbit_owner' THEN
    RETURN OLD;
  END IF;
  FOREACH v_row IN ARRAY ARRAY[to_jsonb(OLD), to_jsonb(NEW)] LOOP
    CONTINUE WHEN v_row IS NULL;
    SELECT d.status INTO v_status FROM public.sales_documents d
    WHERE d.tenant_id = (v_row->>'tenant_id')::uuid AND d.id = (v_row->>'document_id')::uuid
    FOR SHARE;
    IF v_status = 'issued' OR (v_status IS NULL AND v_row = to_jsonb(OLD)) THEN
      RAISE EXCEPTION 'document % is issued or not visible', v_row->>'document_id' USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN coalesce(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE TRIGGER sales_document_part_rules BEFORE INSERT OR UPDATE OR DELETE ON "sales_document_lines" FOR EACH ROW EXECUTE FUNCTION public.check_sales_document_part();
--> statement-breakpoint
CREATE TRIGGER sales_document_part_rules BEFORE INSERT OR UPDATE OR DELETE ON "sales_document_taxes" FOR EACH ROW EXECUTE FUNCTION public.check_sales_document_part();
--> statement-breakpoint
-- reversed_at changes only from empty to a value.
CREATE FUNCTION public.check_payment_reversal() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.reversed_at IS NOT NULL)
    OR (TG_OP = 'UPDATE' AND OLD.reversed_at IS NOT NULL AND NEW.reversed_at IS DISTINCT FROM OLD.reversed_at)
  THEN
    RAISE EXCEPTION 'payment % can only be reversed once, after it was recorded', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER payment_reversal BEFORE INSERT OR UPDATE ON "payments" FOR EACH ROW EXECUTE FUNCTION public.check_payment_reversal();
