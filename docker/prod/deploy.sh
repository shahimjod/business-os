#!/bin/sh
# Forced command for the GitHub Actions deploy key (see docs/deploy/RUNBOOK.md). Installed once on the server by the admin;
# the workflow never writes this file. Reads a tar stream on stdin (.env, compose.staging.yml, Caddyfile, init-roles.sh),
# validates it, installs it into /opt/orbit, then pulls, migrates and starts the stack. Arguments from the client are ignored.
set -eu
umask 077
D=/opt/orbit
exec 9>"$D/.deploy.lock"
flock -n 9 || { echo "another deploy is running" >&2; exit 1; }
T=$(mktemp -d "$D/.incoming.XXXXXX")
trap 'rm -rf "$T"' EXIT HUP INT TERM PIPE

# Cap input at 1 MiB; a stream cut at the cap yields a truncated tar, which tar rejects (or the file-list check below does).
head -c 1048576 | tar -x -f - -C "$T" --no-same-owner --no-same-permissions
# Exactly the four expected regular files (no symlinks, dirs or extras).
[ "$(find "$T" -mindepth 1 | wc -l)" -eq 4 ] || { echo "bundle must contain exactly 4 files" >&2; exit 1; }
for f in .env Caddyfile compose.staging.yml init-roles.sh; do
  [ -f "$T/$f" ] && [ ! -L "$T/$f" ] || { echo "missing or non-regular $f" >&2; exit 1; }
done
[ "$(grep -c '^ORBIT_IMAGE=' "$T/.env")" -eq 1 ] && grep -qx "ORBIT_IMAGE='ghcr.io/shahimjod/business-os'" "$T/.env" || { echo "unexpected ORBIT_IMAGE" >&2; exit 1; }
[ "$(grep -c '^ORBIT_TAG=' "$T/.env")" -eq 1 ] && grep -qE "^ORBIT_TAG='[0-9a-f]{40}'$" "$T/.env" || { echo "ORBIT_TAG must be a single commit SHA" >&2; exit 1; }
docker compose -f "$T/compose.staging.yml" --env-file "$T/.env" config -q

chmod 600 "$T/.env"
chmod 644 "$T/compose.staging.yml" "$T/Caddyfile" "$T/init-roles.sh" # mounted into containers running as other users
# Validate the new Caddyfile before it is installed: a broken one stops the deploy, not the site.
docker compose -f "$T/compose.staging.yml" --env-file "$T/.env" run --rm --no-deps -T caddy caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile
mv -f "$T/.env" "$T/compose.staging.yml" "$T/Caddyfile" "$T/init-roles.sh" "$D/"

cd "$D"
DC="docker compose -f compose.staging.yml --env-file .env"
$DC pull web worker migrate caddy postgres
$DC run --rm migrate
$DC up -d web worker caddy
# The mv above gave the Caddyfile a new inode; a running caddy still mounts the old one and `up -d` ignores content changes.
$DC up -d --force-recreate --no-deps caddy
docker image prune -f >/dev/null
