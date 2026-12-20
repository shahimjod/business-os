DROP INDEX "companies_tenant_name_idx";--> statement-breakpoint
DROP INDEX "people_tenant_name_idx";--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "name_key" text GENERATED ALWAYS AS (lower(name)) STORED;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "name_key" text GENERATED ALWAYS AS (lower(coalesce(last_name, '') || ' ' || first_name)) STORED;--> statement-breakpoint
CREATE INDEX "companies_tenant_name_key_idx" ON "companies" USING btree ("tenant_id","name_key","id");--> statement-breakpoint
CREATE INDEX "companies_tenant_created_idx" ON "companies" USING btree ("tenant_id","created_at","id");--> statement-breakpoint
CREATE INDEX "people_tenant_name_key_idx" ON "people" USING btree ("tenant_id","name_key","id");--> statement-breakpoint
CREATE INDEX "people_tenant_created_idx" ON "people" USING btree ("tenant_id","created_at","id");