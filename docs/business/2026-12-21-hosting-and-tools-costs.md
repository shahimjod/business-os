# Going live: hosting, tools and costs (researched 2026-12-21)

Prices come from the providers' own pricing pages, read on 2026-12-21 unless marked otherwise. They are in USD (Hetzner: USD from its price export, excl. VAT). Prices change, so re-check before you buy.

## What Orbit needs to run

| Need | Why | In the code today |
|---|---|---|
| A server for the web app and the background worker | Next.js app plus the outbox worker (emails, events) | Docker image, `docker/prod/compose.staging.yml` |
| PostgreSQL 17 **with the `vector` extension** | All data; RLS for tenant isolation; `vector` for the AI phase | `pgvector/pgvector:pg17` image |
| Email sending (SMTP) | Sign-up verification, password reset, invites | any SMTP (`SMTP_*`) |
| File storage (S3-compatible) | Attachments, logos, exports (Phase 0B) | MinIO locally, unused yet |
| Domain + HTTPS | A real web address | Caddy makes HTTPS certificates for free |
| Backups | Losing customer data ends the business | not set up yet |
| Error monitoring | See crashes before customers report them | not set up yet |
| Payments | Paid plans (Phase 2 launch) | spec says Stripe (Phase 0B) |
| AI model API | Phase 3 assistant | not started |
| CI | Tests on every PR | GitHub Actions (free) |

## 1. Servers and database: provider comparison

### Free options (good for the demo / pitch now)

| Provider | What is free | Catch |
|---|---|---|
| **Oracle Cloud Always Free** | Arm (Ampere A1) **2 OCPU + 12 GB RAM** as 1–2 VMs, 200 GB block storage, 10 TB/month outbound traffic ([Oracle](https://www.oracle.com/cloud/free/)) | Oracle **halved** this from 4 OCPU / 24 GB ([heise](https://www.heise.de/en/news/Oracle-halves-free-cloud-resources-11334516.html)); our `docs/deploy/STAGING_SETUP.md` still says 4/24 and must be updated. Users report free VMs being disabled ([Oracle forum](https://community.oracle.com/customerconnect/discussion/980654/always-free-a1-disabled-at-2-ocpu-12-gb-boot-storage-reduced-to-194-gb)). Fine for a demo, **not for paying customers**. |
| Google Cloud Run free tier | 240,000 vCPU-seconds and 450,000 GiB-seconds per month ([Google](https://cloud.google.com/run/pricing)) | The database is not free: Cloud SQL is billed per hour (below). |
| Render free | Web service with 512 MB RAM ([Render](https://render.com/pricing)) | "Limitations apply" (sleeps); too small for web + worker + DB. |
| Neon / Supabase free | Small Postgres databases ([Neon](https://neon.com/pricing), [Supabase](https://supabase.com/pricing)) | Supabase pauses free projects after 1 week of inactivity. |

### Paid options (for the paid launch)

Monthly price for roughly "app server 2 vCPU / 4 GB + small database":

| Provider | App server | Managed Postgres | Approx. total / month | Notes |
|---|---|---|---|---|
| **Hetzner** (self-managed DB on the same VM) | CPX22, 2 vCPU: **$19.49** Helsinki, $22.99 Nuremberg, **$30.99 Singapore** ([Hetzner price export](https://www.hetzner.com/cloud)) | none (run Postgres in Docker, as now) | **$20–31** | Cheapest. Traffic: 20 TB in EU but only 1 TB in Singapore, then $8.49/TB. Hetzner raised prices in 2026 ([C9 Group](https://c9group.dev/en/articles/hetzner-european-cloud-review)). We must run backups ourselves. |
| **DigitalOcean** | Droplet 2 vCPU / 4 GiB: **$24** ([DO](https://www.digitalocean.com/pricing/droplets)) | 1 GiB: **$15.15**, 2 GiB: $30.45, 4 GiB: $60.90 ([DO](https://www.digitalocean.com/pricing/managed-databases)) | **$39–55** | Managed DB = automatic backups, updates. Simple. |
| **AWS Lightsail** | 4 GB plan: **$24** ([AWS docs](https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-your-amazon-lightsail-bill.html)) | 1 GB: **$15**, 4 GB: $60; high availability = 2× ([AWS docs](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-frequently-asked-questions-faq-billing-and-account-management.html)) | **$39–84** | Mumbai region has half the traffic allowance. Not checked: whether Lightsail Postgres allows the `vector` extension. |
| **Azure** | (VM price not collected) | Flexible Server B1ms 1 vCPU / 2 GiB: **$12.41** ([Azure](https://azure.microsoft.com/en-us/pricing/details/postgresql/flexible-server/)) | ~$35–60 (estimate) | Cheapest managed Postgres found; plus a VM or App Service. |
| **Google Cloud** | Cloud Run (free tier, then $0.000018 per vCPU-second) | Cloud SQL Enterprise: $0.0413 per vCPU-hour + $0.007 per GiB-hour ([Google](https://cloud.google.com/sql/pricing)) → 1 vCPU / 4 GiB ≈ **$50** (my calculation, 730 h) | **$50–70** | Most expensive at small size; scales well later. |
| **Render** | 1 CPU / 2 GB: **$25**; 512 MB: $7 ([Render](https://render.com/pricing)) | not collected | ~$50+ (estimate) | Easiest (no server admin), costs more. |
| Neon / Supabase (DB only) | — | Neon Launch from $16/month; Supabase Pro **$25/month** incl. $10 compute credit ([Neon](https://neon.com/pricing), [Supabase](https://supabase.com/pricing)) | DB only | Serverless Postgres; pair with any app host. |

**Recommendation (my inference):**
- **Now (demo / pitch, ~50% done): Oracle Always Free + free tools = $0/month.** The 2 OCPU / 12 GB VM still runs web + worker + Postgres for a demo.
- **Paid launch (Phase 2): DigitalOcean (app $24 + managed Postgres $15–30)** if we want managed backups with no admin work, or **Hetzner ($20–31)** if we accept running backups ourselves. Our Docker setup works on both, so switching later costs a day, not a rewrite.
- **Big scale (hundreds of tenants):** move the database to a managed high-availability Postgres (DO 4 GiB HA ≈ 2 × $60.90, or Cloud SQL / Azure) and run 2+ app servers behind a load balancer: roughly **$200–400/month** (estimate).

## 2. Other tools

| Tool | Free tier | First paid step | Source |
|---|---|---|---|
| **Email — Resend** | 3,000 emails/month, 100/day | Pro **$20/month** for 50,000; extra $0.90 per 1,000 | [Resend](https://resend.com/pricing) |
| **Email — Amazon SES** | — | **$0.10 per 1,000** emails | [AWS](https://aws.amazon.com/ses/pricing/) |
| **Email — Brevo** | Free plan (our staging guide assumed 300/day; not confirmed on today's page) | Starter from about £6/month, 5,000 emails/month | [Brevo](https://www.brevo.com/pricing/) |
| **File storage — Cloudflare R2** | 10 GB-month, 1 M writes, 10 M reads per month; **no egress fees** | $0.0185 per GB-month | [Cloudflare](https://developers.cloudflare.com/r2/pricing/) |
| **File storage — Backblaze B2** | — | $6.95 per TB/month, free egress up to 3× storage | [Backblaze](https://www.backblaze.com/cloud-storage/pricing) |
| **Error monitoring — Sentry** | Developer plan: 5,000 errors/month | Team **$29/month** (50,000 errors) | [Sentry](https://sentry.io/pricing/) |
| **Uptime / logs — Better Stack** | free for personal use | (paid prices not collected) | [Better Stack](https://betterstack.com/pricing) |
| **CDN / DNS — Cloudflare** | Free plan | — | [Cloudflare](https://www.cloudflare.com/plans/) |
| **CI — GitHub** | Free: 2,000 CI minutes/month | Team: 3,000 minutes/month | [GitHub](https://github.com/pricing) |
| **Domain** | — | about $10–15/year for a `.com` (estimate, not researched) | — |
| **AI API — Claude Haiku 5.5** (Phase 3) | none (prepaid credits, $5 minimum) | $0.10 per million input tokens, $0.50 per million output tokens | [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) |
| **AI API — Claude Sonnet 5.5** | — | $2 / $10 per million input / output tokens | [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) |

## 3. Payments (important for an India-based company)

| Provider | Fee | Catch | Source |
|---|---|---|---|
| **Stripe India** | 2% Indian cards, 3% international cards; Billing (subscriptions) +0.7% | **Invite-only in India** since 2024; many Indian SaaS founders cannot get an account | [Stripe](https://stripe.com/in/pricing), [Medianama](https://www.medianama.com/2024/06/223-stripe-invite-only-services-in-india-temporarily-citing-regulations/), [Playto 2026](https://playto.so/blogs/why-is-my-stripe-account-suspended-in-india-causes-and-what-to-do-2026) |
| **Paddle** (merchant of record) | **5% + 50¢** per sale | Paddle is the seller of record and handles sales tax/VAT worldwide | [Paddle](https://www.paddle.com/pricing) |
| **Razorpay** | US page: 2.70% + $0.30 per card | The India pricing page redirected to the US page, so India rates were **not verified** | [Razorpay](https://razorpay.com/us/pricing/) |

**Decision needed before Phase 0B billing:** the spec names Stripe. If Stripe is not available to us, billing must target Razorpay (India customers) and/or Paddle (international customers). That is an architecture decision for the Technical Lead.

## 4. Totals by stage

| Stage | What runs | Monthly cost |
|---|---|---|
| **Now: demo / pitch (~50%)** | Oracle Always Free VM, DuckDNS or a domain, Brevo/Resend free, Cloudflare free, Sentry free, GitHub free | **$0** (+ about $1/month if we buy a domain) |
| **Paid launch (first customers)** | DigitalOcean app $24 + managed Postgres $15 (or Hetzner $20–31 all-in), Resend Pro $20 (only when over 3,000 emails/month), R2 ~$0–1, Sentry free → Team $29 later, domain ~$1 | **about $40–75** (+ payment fees per sale) |
| **Growth (hundreds of tenants)** | 2 app servers + load balancer, HA managed Postgres, Sentry Team, Resend Pro/Scale, AI API usage | **about $200–400 + AI usage** (estimate) |

For comparison, Zoho CRM charges US$14 / $23 / $40 per user per month (Standard / Professional / Enterprise) ([Zoho](https://www.zoho.com/crm/zohocrm-pricing.html)); at launch, one paying 5-user team at Zoho-like prices would cover the whole hosting bill.

## Not checked

- RAM sizes for Hetzner CPX types (the price export lists vCPUs only).
- Whether AWS Lightsail Postgres supports the `vector` extension.
- DigitalOcean and Hetzner India-nearby regions beyond Singapore (DigitalOcean Bangalore not checked).
- Razorpay India rates; Brevo's current free daily limit; Better Stack paid prices; domain prices.
