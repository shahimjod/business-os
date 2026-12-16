ALTER TABLE "invitations" DROP CONSTRAINT "invitations_email_lowercase";--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_email_lowercase" CHECK ("invitations"."email" = lower(btrim("invitations"."email")));--> statement-breakpoint
-- Invitation acceptance happens before the user belongs to the tenant, so the lookup by token hash
-- must cross tenants. Same pattern as 0006: SELECT-only policy for orbit_owner, read through a
-- SECURITY DEFINER function that matches one exact hash and returns no token material.
CREATE POLICY identity_lookup ON public.invitations FOR SELECT TO orbit_owner USING (true);
--> statement-breakpoint
CREATE FUNCTION public.invitation_by_token_hash(p_hash text)
RETURNS TABLE (id uuid, tenant_id uuid, email text, role_id uuid, expires_at timestamptz, accepted_at timestamptz, revoked_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT i.id, i.tenant_id, i.email, i.role_id, i.expires_at, i.accepted_at, i.revoked_at
  FROM public.invitations i
  WHERE i.token_hash = p_hash
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.invitation_by_token_hash(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.invitation_by_token_hash(text) TO orbit_app;
