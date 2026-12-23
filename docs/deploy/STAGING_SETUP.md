# Staging server — account setup (free tier)

Decision 2026-12-18 (see `docs/DECISIONS.md`): a free staging server shows the app to management every day. It updates automatically from `develop`. Paid hosting comes at launch. Everything is configured through environment variables, so switching provider later means changing settings, not code.

| Part | Free provider | Paid switch later |
|---|---|---|
| Server (Postgres + web + worker + Caddy in Docker) | Oracle Cloud Always Free VM (Ampere A1, ARM) | Any paid VPS (same Docker files) or managed Postgres (`DATABASE_URL_*`) |
| Web address + HTTPS | DuckDNS subdomain + automatic Let's Encrypt certificate (Caddy) | Own domain: change the domain setting |
| Email | Brevo free SMTP (300/day) | Any SMTP provider: change `SMTP_*` |
| Files (later) | MinIO on the same VM | S3 / R2: change `S3_*` |
| Deploys | GitHub Actions on merge to `develop` | Same |

**Security rules:** never paste passwords, keys or tokens into chat, issues or files in the repo. Secrets go only into GitHub repository secrets (step 5) or your password manager. Oracle asks for a card to verify identity. Always Free resources are not charged, but **do not click "Upgrade to paid account"**.

## Step 1 — SSH key (on your Windows PC, PowerShell)

```powershell
ssh-keygen -t ed25519 -f "$HOME\.ssh\orbit_staging" -C "orbit-staging"
```

Press Enter twice to skip the passphrase (the deploy workflow needs a key without one). Two files are created: `orbit_staging` is private, and you never share it; `orbit_staging.pub` is public.

## Step 2 — Oracle Cloud VM

1. Sign up at https://www.oracle.com/cloud/free/ . Pick a **home region** close to you. It cannot be changed later.
2. Menu → Compute → Instances → **Create instance**.
   - Name: `orbit-staging`
   - Image: **Canonical Ubuntu 24.04**
   - Shape: **Ampere → VM.Standard.A1.Flex**, 2 OCPU, 12 GB memory (the Always Free limit since Oracle halved it in 2026).
   - Networking: keep the default VCN and public subnet, and **Assign a public IPv4 address**.
   - SSH keys: **Upload public key** → choose `orbit_staging.pub`.
   - Boot volume: default (up to 200 GB is free).
   - If you get "Out of capacity", try again later or pick another availability domain.
3. After it starts, copy its **Public IP address**.
4. Make the IP permanent: Instance → Attached VNICs → IPv4 addresses → edit → **Reserved public IP** (free, 1 included).
5. Open web ports: Networking → Virtual cloud networks → your VCN → Security Lists → Default → **Add ingress rules**:
   - Source `0.0.0.0/0`, TCP, destination port `80`
   - Source `0.0.0.0/0`, TCP, destination port `443`

## Step 3 — DuckDNS address

1. Go to https://www.duckdns.org and sign in with GitHub.
2. Add a subdomain, for example `orbit-staging` → the site will be `https://orbit-staging.duckdns.org`.
3. Set **current ip** to the Oracle reserved IP and click update.

## Step 4 — Brevo email

1. Sign up at https://www.brevo.com (free plan).
2. Senders, domains & dedicated IPs → **Senders** → add and verify the email address that verification mails will come from (a Gmail address works).
3. SMTP & API → **SMTP** tab → note the SMTP server (`smtp-relay.brevo.com`), port `587` and **Login**. Generate an **SMTP key**. Keep it in your password manager; you will paste it into GitHub secrets in step 5.

## Step 5 — tell Claude

Send in chat only: the public IP, the DuckDNS address and the sender email address. **No keys or passwords.** Claude then:

1. connects with your local key file (`$HOME\.ssh\orbit_staging`) to install Docker and the firewall rules,
2. gives you the exact list of GitHub secrets to add (you add them yourself in GitHub → Settings → Secrets and variables → Actions),
3. runs the first deploy and sends the live link.
