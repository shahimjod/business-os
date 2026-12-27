CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE INDEX "people_search_idx" ON "people" USING gin (("first_name" || ' ' || coalesce("last_name", '')) gin_trgm_ops,"email" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX "companies_search_idx" ON "companies" USING gin ("name" gin_trgm_ops,"domain" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX "deals_search_idx" ON "deals" USING gin ("name" gin_trgm_ops);
--> statement-breakpoint
-- FORCE RLS binds the owner too: the functions below read through these SELECT-only policies (pattern of 0006).
-- So a SELECT or subquery in a later migration sees every tenant's rows here: filter by tenant_id yourself.
CREATE POLICY record_search ON public.people FOR SELECT TO orbit_owner USING (true);
--> statement-breakpoint
CREATE POLICY record_search ON public.companies FOR SELECT TO orbit_owner USING (true);
--> statement-breakpoint
CREATE POLICY record_search ON public.deals FOR SELECT TO orbit_owner USING (true);
--> statement-breakpoint
-- Ids of the tenant's people matching an ILIKE pattern. NULL = "ask the normal query": the pattern has no three
-- letters or digits in a row (the trigram index cannot serve it), or more than p_max rows match.
-- Only narrows a query that applies RLS, scope and the text match itself; never use its result without them.
CREATE FUNCTION public.search_people_ids(p_pattern text, p_owner_ids text[], p_max integer)
RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET plan_cache_mode = 'force_custom_plan'
AS $$
DECLARE
  v_tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  v_ids uuid[];
BEGIN
  IF p_pattern !~ '[[:alnum:]]{3}' THEN RETURN NULL; END IF;
  SELECT coalesce(array_agg(h.id), '{}') INTO v_ids FROM (
    SELECT p.id FROM public.people p
    WHERE p.tenant_id = v_tenant
      AND (p_owner_ids IS NULL OR p.owner_id = ANY (p_owner_ids))
      AND (p.first_name || ' ' || coalesce(p.last_name, '') ILIKE p_pattern OR p.email ILIKE p_pattern)
    LIMIT p_max + 1
  ) h;
  RETURN CASE WHEN cardinality(v_ids) <= p_max THEN v_ids END;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.search_people_ids(text, text[], integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.search_people_ids(text, text[], integer) TO orbit_app;
--> statement-breakpoint
-- As search_people_ids.
CREATE FUNCTION public.search_company_ids(p_pattern text, p_owner_ids text[], p_max integer)
RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET plan_cache_mode = 'force_custom_plan'
AS $$
DECLARE
  v_tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  v_ids uuid[];
BEGIN
  IF p_pattern !~ '[[:alnum:]]{3}' THEN RETURN NULL; END IF;
  SELECT coalesce(array_agg(h.id), '{}') INTO v_ids FROM (
    SELECT c.id FROM public.companies c
    WHERE c.tenant_id = v_tenant
      AND (p_owner_ids IS NULL OR c.owner_id = ANY (p_owner_ids))
      AND (c.name ILIKE p_pattern OR c.domain ILIKE p_pattern)
    LIMIT p_max + 1
  ) h;
  RETURN CASE WHEN cardinality(v_ids) <= p_max THEN v_ids END;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.search_company_ids(text, text[], integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.search_company_ids(text, text[], integer) TO orbit_app;
--> statement-breakpoint
-- As search_people_ids.
CREATE FUNCTION public.search_deal_ids(p_pattern text, p_owner_ids text[], p_max integer)
RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET plan_cache_mode = 'force_custom_plan'
AS $$
DECLARE
  v_tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  v_ids uuid[];
BEGIN
  IF p_pattern !~ '[[:alnum:]]{3}' THEN RETURN NULL; END IF;
  SELECT coalesce(array_agg(h.id), '{}') INTO v_ids FROM (
    SELECT d.id FROM public.deals d
    WHERE d.tenant_id = v_tenant
      AND (p_owner_ids IS NULL OR d.owner_id = ANY (p_owner_ids))
      AND d.name ILIKE p_pattern
    LIMIT p_max + 1
  ) h;
  RETURN CASE WHEN cardinality(v_ids) <= p_max THEN v_ids END;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.search_deal_ids(text, text[], integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.search_deal_ids(text, text[], integer) TO orbit_app;
