-- One-time: a separate local database for QA runs, so they never touch the dev database `orbit`.
-- PowerShell: Get-Content qa/scripts/create-qa-db.sql | docker exec -i business-os-postgres-1 psql -U postgres -v ON_ERROR_STOP=1
-- Roles come from docker/postgres/init.sql.
CREATE DATABASE orbit_qa OWNER orbit_owner;

\connect orbit_qa
CREATE EXTENSION vector;
GRANT CONNECT ON DATABASE orbit_qa TO orbit_app, orbit_worker;
GRANT USAGE ON SCHEMA public TO orbit_app, orbit_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE orbit_owner GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO orbit_app, orbit_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE orbit_owner GRANT USAGE ON SEQUENCES TO orbit_app, orbit_worker;
