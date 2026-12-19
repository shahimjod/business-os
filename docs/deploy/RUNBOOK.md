# Staging deploy runbook

## How it works

Push to `develop` runs `.github/workflows/deploy-staging.yml`:

1. `check` skips everything when the `STAGING_HOST` secret is empty (harmless until the server exists).
2. `image` builds `docker/prod/Dockerfile` for `linux/arm64` (QEMU) and pushes `ghcr.io/shahimjod/business-os:<commit SHA>` and `:staging`.
3. `deploy` writes a `.env` from GitHub secrets (mode 600), copies it with `compose.staging.yml`, `Caddyfile` and `init-roles.sh` to `/opt/orbit/` over SSH, then runs `pull`, `run --rm migrate`, `up -d web worker caddy`.

One image runs three roles (`web`, `worker`, `migrate`); the compose file sets the command. Only Caddy publishes ports (80/443). Postgres is reachable only inside the compose network.

## GitHub secrets (Settings -> Secrets and variables -> Actions)

Server access: `STAGING_HOST`, `STAGING_USER`, `STAGING_SSH_KEY` (private key, no passphrase), `STAGING_KNOWN_HOSTS` (output of `ssh-keyscan -t ed25519 <host>`; verify the fingerprint in the Oracle console first).

App: `SITE_DOMAIN` (e.g. `orbit-staging.duckdns.org`), `BETTER_AUTH_SECRET` (`openssl rand -hex 32`).

Database: `POSTGRES_PASSWORD`, `ORBIT_OWNER_PASSWORD`, `ORBIT_APP_PASSWORD`, `ORBIT_WORKER_PASSWORD` (hex/alphanumeric only: they go into URLs; use `openssl rand -hex 24`). Optional overrides for managed Postgres: `DATABASE_URL_OWNER`, `DATABASE_URL_APP`, `DATABASE_URL_WORKER`.

Mail: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`.

Values cannot contain a single quote. `GITHUB_TOKEN` is automatic. Passwords are only read by Postgres on the first start of an empty volume; changing them later needs `ALTER ROLE` as well.

## First-time server bootstrap (Ubuntu 24.04 ARM, as the `ubuntu` user)

```sh
# Docker engine + compose plugin (official repo)
sudo apt-get update && sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt-get update && sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo usermod -aG docker "$USER"   # log out and in again

# Oracle images ship iptables rules that reject 80/443: insert accepts before the REJECT rule
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save
# (also keep the VCN security list ingress rules for 80 and 443 from STAGING_SETUP.md)

sudo mkdir -p /opt/orbit && sudo chown "$USER": /opt/orbit

# Pull access to the private image: classic PAT with only read:packages
echo "<read-only PAT>" | docker login ghcr.io -u shahimjod --password-stdin
```

Then add the secrets and run the workflow (Actions -> Deploy staging -> Run workflow). The first run builds the image (slow under QEMU, later runs use the cache).

## Roll back

Previous images stay in GHCR tagged by commit SHA. On the server:

```sh
cd /opt/orbit
sed -i "s/^ORBIT_TAG=.*/ORBIT_TAG='<old sha>'/" .env
docker compose -f compose.staging.yml --env-file .env up -d web worker
```

The next push to `develop` redeploys the newest SHA. Migrations are not reverted; only roll back to a SHA whose schema is compatible.

## Back up Postgres

```sh
# /etc/cron.d/orbit-backup  (daily 03:00, keep 14 days)
0 3 * * * ubuntu cd /opt/orbit && docker compose -f compose.staging.yml --env-file .env exec -T postgres pg_dump -U postgres -Fc orbit > /opt/orbit/backups/orbit-$(date +\%F).dump && find /opt/orbit/backups -name '*.dump' -mtime +14 -delete
```

Create the folder first: `mkdir -p /opt/orbit/backups`. Copy dumps off the VM too (the free VM can be reclaimed). Restore: `pg_restore -U postgres -d orbit --clean --if-exists < file.dump` through `docker compose exec -T postgres`.

## Move to paid hosting

- Same Docker files on any VPS: repeat the bootstrap and change `STAGING_HOST`. Restore the latest dump.
- Managed Postgres: set the three `DATABASE_URL_*` secrets (create the `orbit_owner`, `orbit_app` NOSUPERUSER NOBYPASSRLS and `orbit_worker` NOSUPERUSER BYPASSRLS roles, `vector` extension and default privileges as in `docker/prod/init-roles.sh`), then remove the `postgres` service and its `depends_on` from the compose file.
- Email: change `SMTP_*` and `MAIL_FROM` to the paid provider.
- Domain: change `SITE_DOMAIN` (the app URL follows) and point DNS at the server; Caddy gets a new certificate on the next start.
- Different image registry or name: change `IMAGE` in the workflow.

## Known limits

The image is large (about 2 GB: dev dependencies are needed for `tsx` and the build). Worker has no health check (no port); Docker restarts it on crash.
