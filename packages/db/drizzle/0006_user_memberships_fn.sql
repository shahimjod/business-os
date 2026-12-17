-- Cross-tenant identity lookup for orbit_app without owner credentials.
-- FORCE RLS binds the owner too, so the SECURITY DEFINER function (owned by orbit_owner) reads through
-- SELECT-only policies scoped TO orbit_owner. orbit_app can never assume orbit_owner, so it reaches
-- these rows only through the function below.
CREATE POLICY identity_lookup ON public.memberships FOR SELECT TO orbit_owner USING (true);
--> statement-breakpoint
CREATE POLICY identity_lookup ON public.membership_roles FOR SELECT TO orbit_owner USING (true);
--> statement-breakpoint
CREATE POLICY identity_lookup ON public.roles FOR SELECT TO orbit_owner USING (true);
--> statement-breakpoint
CREATE FUNCTION public.user_memberships(p_user_id text)
RETURNS TABLE (tenant_id uuid, tenant_name text, status text, role_keys text[])
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT m.tenant_id, t.name, m.status,
         coalesce(array_agg(r.key ORDER BY r.key) FILTER (WHERE r.key IS NOT NULL), '{}')
  FROM public.memberships m
  JOIN public.tenants t ON t.id = m.tenant_id
  LEFT JOIN public.membership_roles mr ON mr.membership_id = m.id AND mr.tenant_id = m.tenant_id
  LEFT JOIN public.roles r ON r.id = mr.role_id AND r.tenant_id = m.tenant_id
  WHERE m.user_id = p_user_id AND m.status = 'active'
  GROUP BY m.id, m.tenant_id, t.name, m.status, m.created_at
  ORDER BY m.created_at, m.id
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.user_memberships(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.user_memberships(text) TO orbit_app;
