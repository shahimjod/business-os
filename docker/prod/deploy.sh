#!/bin/sh
# Forced command for the GitHub Actions deploy key (see docs/deploy/RUNBOOK.md). Installed once on the server by the admin;
# the workflow never writes this file. Reads a tar stream on stdin (.env, compose.staging.yml, Caddyfile, init-roles.sh),
# validates it, installs it into /opt/orbit, then pulls, migrates and starts the stack. Arguments from the client are ignored.
set -eu
umask 077
D=/opt/orbit
T=$(mktemp -d "$D/.incoming.XXXXXX")
trap 'rm -rf "$T"' EXIT

tar -x -f - -C "$T" --no-same-owner --no-same-permissions
# Exactly the four expected regular files, nothing else.
[ "$(ls -A "$T" | LC_ALL=C sort | tr '\n' ' ')" = ".env Caddyfile compose.staging.yml init-roles.sh " ] || { echo "unexpected bundle contents" >&2; exit 1; }
[ -z "$(find "$T" ! -type f ! -path "$T")" ] || { echo "bundle must contain regular files only" >&2; exit 1; }
grep -qx "ORBIT_IMAGE='ghcr.io/shahimjod/business-os'" "$T/.env" || { echo "unexpected ORBIT_IMAGE" >&2; exit 1; }
grep -qE "^ORBIT_TAG='[0-9a-f]{40}'$" "$T/.env" || { echo "ORBIT_TAG must be a commit SHA" >&2; exit 1; }
docker compose -f "$T/compose.staging.yml" --env-file "$T/.env" config -q

chmod 600 "$T/.env"
chmod 644 "$T/compose.staging.yml" "$T/Caddyfile" "$T/init-roles.sh" # mounted into containers running as other users
mv -f "$T/.env" "$T/compose.staging.yml" "$T/Caddyfile" "$T/init-roles.sh" "$D/"

cd "$D"
DC="docker compose -f compose.staging.yml --env-file .env"
$DC pull web worker migrate caddy postgres
$DC run --rm migrate
$DC up -d web worker caddy
docker image prune -f >/dev/null
