-- Dev/test roles. Passwords are local-only.
-- Schema USAGE grants are re-applied by the Task 2 test-DB reset (it recreates schema public).
CREATE ROLE orbit_owner LOGIN PASSWORD 'orbit_owner';
CREATE ROLE orbit_app LOGIN PASSWORD 'orbit_app' NOSUPERUSER NOBYPASSRLS;
-- cross-tenant system process: DML only, never table owner
CREATE ROLE orbit_worker LOGIN PASSWORD 'orbit_worker' NOSUPERUSER BYPASSRLS;

CREATE DATABASE orbit OWNER orbit_owner;
CREATE DATABASE orbit_test OWNER orbit_owner;

\connect orbit
CREATE EXTENSION vector;
GRANT CONNECT ON DATABASE orbit TO orbit_app, orbit_worker;
GRANT USAGE ON SCHEMA public TO orbit_app, orbit_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE orbit_owner GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO orbit_app, orbit_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE orbit_owner GRANT USAGE ON SEQUENCES TO orbit_app, orbit_worker;

\connect orbit_test
CREATE EXTENSION vector;
GRANT CONNECT ON DATABASE orbit_test TO orbit_app, orbit_worker;
GRANT USAGE ON SCHEMA public TO orbit_app, orbit_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE orbit_owner GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO orbit_app, orbit_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE orbit_owner GRANT USAGE ON SEQUENCES TO orbit_app, orbit_worker;
