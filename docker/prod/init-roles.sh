#!/bin/sh
# Runs once on first start of an empty data volume (docker-entrypoint-initdb.d), as the postgres superuser.
# Mirrors docker/postgres/init.sql for the production database only. Passwords come from container env.
set -eu
: "${ORBIT_OWNER_PASSWORD:?}" "${ORBIT_APP_PASSWORD:?}" "${ORBIT_WORKER_PASSWORD:?}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v owner_pw="$ORBIT_OWNER_PASSWORD" -v app_pw="$ORBIT_APP_PASSWORD" -v worker_pw="$ORBIT_WORKER_PASSWORD" <<'SQL'
CREATE ROLE orbit_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE orbit_app LOGIN PASSWORD :'app_pw' NOSUPERUSER NOBYPASSRLS;
-- cross-tenant system process: DML only, never table owner
CREATE ROLE orbit_worker LOGIN PASSWORD :'worker_pw' NOSUPERUSER BYPASSRLS;
CREATE DATABASE orbit OWNER orbit_owner;
SQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname orbit <<'SQL'
CREATE EXTENSION vector;
GRANT CONNECT ON DATABASE orbit TO orbit_app, orbit_worker;
GRANT USAGE ON SCHEMA public TO orbit_app, orbit_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE orbit_owner GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO orbit_app, orbit_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE orbit_owner GRANT USAGE ON SEQUENCES TO orbit_app, orbit_worker;
SQL
