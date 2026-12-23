-- Backfill Directory grants for tenants created before the directory.* permissions existed.
-- New tenants get them from defaultRoleGrants() at signup. Mirrors defaultRoleGrants: system "member" reads all and
-- writes own; system "viewer" reads all; owner/admin already hold "*". Idempotent (ON CONFLICT DO NOTHING).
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
      ('member', 'directory.company.read', 'all'), ('member', 'directory.person.read', 'all'),
      ('member', 'directory.company.create', 'own'), ('member', 'directory.company.update', 'own'), ('member', 'directory.company.archive', 'own'),
      ('member', 'directory.person.create', 'own'), ('member', 'directory.person.update', 'own'), ('member', 'directory.person.archive', 'own'),
      ('viewer', 'directory.company.read', 'all'), ('viewer', 'directory.person.read', 'all')
    ) AS g(role_key, permission, scope) ON g.role_key = r.key
    -- Explicit tenant filter: the identity_lookup policy lets orbit_owner read every tenant's roles.
    WHERE r.is_system AND r.tenant_id = t
    ON CONFLICT (tenant_id, role_id, permission) DO NOTHING;
  END LOOP;
  -- Later statements in the same migration transaction must not inherit the last tenant.
  PERFORM set_config('app.tenant_id', '', true);
END $$;
