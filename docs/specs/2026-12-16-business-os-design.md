# Orbit Business OS — Design

Status: draft for approval · Date: 2026-12-16 · Companion: `../01-vision-research-recommendations.md` (research, competitors, sources)

Working name **Orbit** is a placeholder (my call; rename is a search-and-replace before launch).

---

## 1. Intent

Build a commercial, multi-tenant SaaS "business operating system" for small and mid-size companies (10–500 employees), sold globally, English-first. It replaces a stack of disconnected tools (CRM, invoicing, accounting, projects, helpdesk, HR, inventory, email marketing, team chat) with one product on **one shared data model**, with an AI assistant and agents that can read and act across every module under the user's own permissions.

Why: incumbents are either broad but fragmented (Zoho), deep but dated (Odoo), or front-office only and expensive (Salesforce, HubSpot). The gap is unified data + modern UX + native AI at an SMB price.

## 2. Goals, non-goals, anti-goals

**Goals**
- Real, working features in every shipped module: persisted data, validation, permissions, tests. No mock data in product screens.
- Strict tenant isolation enforced by the database, not only app code.
- One consistent UX across all modules (same shell, record pages, views, keyboard shortcuts).
- Self-serve SaaS: signup → trial → paid plan without talking to anyone.
- Ship incrementally: each phase is usable on its own.

**Non-goals (for now)**
- Native mobile apps (responsive web only; PWA later).
- Localized payroll, e-invoicing mandates, non-English UI at launch (architecture must allow them later). Exception, amended 2026-12-29: India is the primary market and Saudi Arabia the second, so Phase 2 covers Indian GST invoices, Saudi invoices in Arabic and English, and the ZATCA rules. The Finance core stays independent of the country; the ZATCA connection is a separate module.
- Marketplace for third-party apps (public API + webhooks are in scope; a marketplace is not).
- On-premise distribution.

**Anti-goals (failure even if it "works")**
- A pretty landing page or dashboard with fake numbers.
- Any path where one tenant can see another tenant's data.
- Modules that look and behave like separate products.
- AI that takes external or destructive actions (send email, post payment, delete) without a human confirming.
- Floating-point money or a ledger that doesn't balance.

## 3. Constraints

- Global from day one: multi-currency, configurable tax, time zones, locale formatting, i18n-ready strings.
- Accessibility: WCAG 2.2 AA.
- Dev machine is Windows; everything must run via Docker Compose + Node. No OS-specific scripts (use Node/pnpm scripts, not bash).
- Small team (initially one developer + Claude): favor fewer moving parts.
- Data privacy: tenant export + deletion, audit log, encryption in transit; secrets only in env.

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | TypeScript modular monolith (Next.js + Postgres) + worker | One language/types end-to-end; must build own generic record UI (no Django-admin equivalent) | **Chosen by user** |
| B | Python/Django API + React SPA | Mature ORM/admin, Odoo-like; two languages, duplicated types, slower for small team | Rejected |
| C | Fork open-source base (Open Mercato, Twenty, ERPNext) | Fast start; inherits data model, design limits, copyleft licenses | Rejected for an owned commercial product |

## 5. Decisions (made with user)

1. Commercial SaaS sold to other companies.
2. Global, English-first launch.
3. Approach A: TypeScript modular monolith.
4. **Launch timing**: end of Phase 1 is an internal milestone. Paid public launch after Phase 2 (Finance). Production hardening (hosting, backups/restore, monitoring/alerting, transactional email provider, Stripe live mode, ToS/privacy policy/DPA, support channel) is a "Launch readiness" track scheduled alongside Phase 2. Phases 0–1 run locally and on a staging deploy with Stripe test mode.
5. **Pricing & packaging (initial)**: every member with login = paid seat; read-only "viewer" seats free (cannot create/edit, do not count). Trial: 14 days, all modules, no card. Plans carry module entitlements + limits on storage (GB), API calls/month, AI credits/month. Actual prices and bundles configured in Stripe later; `plans` table stores entitlements/limits and maps to Stripe price IDs. Seat check enforced on invite/role change.
6. **Data residency**: `tenants.region` column from day one (default `us`), storage bucket and DB connection resolved via region in one place (`core/region`). One US region at launch; EU region added when the first EU customer requires it. SOC 2 not targeted yet, but audit log is append-only and retained ≥ 1 year, and encryption at rest is required of whichever host is chosen.

## 6. Architecture

### 6.1 Repository layout (pnpm + Turborepo)

```
apps/
  web/                 Next.js 16 App Router: UI, server actions, /api/v1 REST, auth routes, Stripe webhooks
  worker/              Node process: pg-boss consumers (outbox, workflows, email, AI agents, imports, schedules)
packages/
  db/                  Drizzle schema, migrations, RLS policies, seed
  core/                kernel: tenancy context, auth/RBAC, entitlements, audit, outbox/events, custom fields,
                       activity timeline, files, notifications, search, money/tax/currency utils
  ui/                  design tokens + components (Tailwind v4 + shadcn/Radix), generic record views
  modules/<name>/      crm, finance, projects, support, automation, hr, inventory, marketing, comms
                       each: schema.ts, service.ts (only public API), events.ts, tools.ts (AI), ui/, tests/
  ai/                  assistant runtime, tool registry, retrieval (pgvector), agent runner
  config/              eslint, tsconfig, tailwind presets
docker-compose.yml     postgres(+pgvector), minio, mailpit, stripe-cli (optional)
```

Module boundary rule (lint-enforced via eslint import rules): a module may import only `core`, `db`, `ui`, and other modules' `service.ts`/`events.ts`. Never another module's tables directly. One recorded exception (2026-12-23, DECISIONS): org's `removeMember` reassigns `owner_id` on `companies`, `people` and `deals` directly, because those modules depend on org.

### 6.2 Request flow

UI (server components / server actions) and `/api/v1` both call module **services**. Services: validate input (Zod) → check permission + entitlement → open transaction with tenant context → write data + audit row + outbox event → commit. Worker picks up outbox events.

### 6.3 Multi-tenancy

- Tables: `tenants` (= organization/company account). Every tenant-owned table has `tenant_id uuid not null`, indexed (usually leading column of composite indexes).
- **RLS**: enabled and forced on all tenant tables. Policy: `tenant_id = current_setting('app.tenant_id')::uuid`. App connects as a non-owner role without `BYPASSRLS`. Each request runs in a transaction that does `set_config('app.tenant_id', $1, true)` (transaction-local, safe with connection pooling).
- Platform/admin and auth tables (users, sessions, tenants, plans) live outside RLS and are only reachable via `core` services.
- A user can belong to multiple tenants (`memberships`); active tenant stored in session; switcher in UI.
- Automated test: for every tenant table, a test proves tenant B cannot read/write tenant A's rows (generated from schema metadata so new tables are covered automatically).

### 6.4 Identity, auth, access

- **Better Auth** with plugins: email+password (argon2id), email verification, magic link, Google + Microsoft OAuth, TOTP 2FA, organizations/invitations. Passkeys and SAML SSO later (enterprise plan).
- Sessions: httpOnly, Secure, SameSite=Lax cookies; CSRF protection on mutations; rate limiting on auth and API routes.
- **RBAC**: roles per tenant (Owner, Admin, Member, + custom). Permissions are `module.resource.action` strings (e.g. `crm.deal.update`). Record scope per permission: own / team / all. Teams exist in core.
- **Entitlements**: tenant's plan determines which modules are enabled and seat/usage limits. Checked in services (not only UI). Disabled modules are hidden in nav and return 403 via API.
- **Audit log**: append-only table, every mutation (actor, tenant, entity, before/after diff, ip, user agent, via=ui|api|ai|workflow). Read-only UI in settings.
- **Platform super-admin**: separate area (`/platform`), separate role on users table, list tenants/plans/usage, impersonate with explicit reason, every impersonated action audited and visible to the tenant owner.

### 6.5 Billing (SaaS)

- Stripe Billing: products = modules/bundles, per-seat prices, monthly/annual, 14-day trial without card (my call; tweakable).
- Stripe Checkout + Customer Portal for card/plan changes (no card data touches our servers).
- Webhooks (`/api/stripe/webhook`, signature verified, idempotent by event id) update `subscriptions` and entitlements.
- Trial end / failed payment → read-only mode (data never deleted on non-payment within a grace period; deletion only on explicit request or after documented retention).

### 6.6 Shared kernel features (used by every module)

- **Records & custom fields**: each module defines typed core columns; tenants add custom fields stored in `custom_fields jsonb` with definitions in `field_definitions` (type, label, options, required, validation). Filterable in views without a database index: under forced row-level security Postgres does not use a GIN index for these conditions (amended 2026-12-24, see `docs/DECISIONS.md`). Custom objects (tenant-defined tables) are a later phase, built on the same definitions.
- **Activity timeline**: `activities` table (polymorphic: `subject_type`, `subject_id`) — notes, calls, emails, status changes, linked records from any module. One timeline component. CRM notes and tasks are `activities` rows (kind `note`/`task`, typed columns from migration 0020; DECISIONS 2026-12-23); the record timeline merges `audit_log` and `activities`.
- **Saved views**: per object — table/kanban/calendar/timeline, filters, sort, columns, grouping; personal or shared.
- **Files**: S3-compatible storage, signed URLs, tenant-prefixed keys, attached to any record.
- **Notifications**: in-app (realtime via SSE) + email digest; user preferences.
- **Search**: trigram indexes (`pg_trgm`) for ⌘K record search (amended 2026-12-27, was full-text); pgvector embeddings for semantic/AI search (Phase 3).
- **Money**: `bigint` minor units + `char(3)` currency; currency table with minor-unit exponent; FX rates table (daily fetch job); never float.
- **Tax**: tenant-defined tax rates and groups (name, rate, inclusive/exclusive, compound, region tag, reverse charge flag). Lines reference tax codes; totals computed in one shared function with tested rounding (half up, once per tax rate and document; amended 2026-12-27).
- **i18n**: all UI strings through a translation function (English catalog at launch); dates/numbers/currency via `Intl`; tenant + user time zone.
- **Events/outbox**: `outbox_events (id, tenant_id, type, payload, created_at, processed_at, attempts)`. Worker polls via pg-boss, at-least-once delivery; consumers idempotent.
- **Public API & webhooks**: `/api/v1/*` REST, OpenAPI generated from Zod schemas, tenant API keys (hashed, scoped permissions), outgoing webhooks with HMAC signatures and retries.

### 6.7 AI layer

- Provider: Claude API via official Anthropic TypeScript SDK. Models: `claude-sonnet-5-5` (assistant default), `claude-haiku-5-5` (summaries, classification), `claude-opus-5-5` (multi-step agent planning). Model IDs in config, not code.
- **Tool registry**: each module's `tools.ts` exports typed tools (Zod input schema, permission required, `readOnly | write | external` class). Assistant receives only tools the current user is permitted to use in an enabled module.
- **Safety**: `write` tools return a proposed change the user confirms in UI before execution; `external` tools (send email, charge, post) always require confirmation. All tool calls audited with `via=ai`.
- **Retrieval**: embeddings stored in `embeddings` table (pgvector, tenant_id, RLS) for records, notes, emails, docs; refreshed by outbox events. Embedding provider is a config choice (Anthropic does not offer an embeddings model; use Voyage AI or an open model — builder may pick).
- **Agents** (Phase 11): event- or schedule-triggered, run in worker, produce items in a **review queue**; nothing external without approval unless the tenant explicitly enables auto-approve per agent and action.
- **Cost control**: per-tenant AI usage metering, monthly quota per plan, prompt caching for system prompts/tool definitions.
- Tenant data is never used for training; stated in terms; AI can be disabled per tenant.

### 6.8 Design system

Direction "calm density" (details and rationale in companion doc §3):
- Tokens (CSS variables) for color, spacing (4px grid), radius (6/8px), typography, shadows, motion; light + dark themes from the same tokens.
- Neutral warm grays; single accent (indigo family, final value tuned during Phase 0 with contrast checks); semantic success/warning/danger/info.
- Geist Sans (UI) + Geist Mono (numbers, IDs, tabular figures). Base UI text 14px.
- App shell: one labeled sidebar (232px) with modules as groups (Home / Directory / Organization …, collapsible as modules grow), main canvas, optional right panel (record detail / AI assistant). Responsive: the sidebar collapses to a drawer on mobile. (Changed 2026-12-20 from rail + contextual sidebar; see DECISIONS.md.)
- Core components: button, input, select, combobox, date picker, dialog, sheet, popover, dropdown, tabs, toast (with undo), data table (virtualized, inline edit, column config), kanban board (drag-drop, keyboard accessible), record page layout, timeline, empty states, skeletons, command palette (⌘K / Ctrl+K), charts.
- Motion: 120–200ms ease-out; spring for panels and drag; `prefers-reduced-motion` honored.
- Marketing site (public homepage, pricing, signup) shares tokens but is a separate route group in `apps/web`. Built in Phase 0 only to the extent signup needs (pricing page + auth pages); fuller marketing site later.

## 7. Modules & phases

Detailed scope for Phases 0–1 (first build). Later phases get their own design pass before building.

### Phase 0 — Foundation
- Monorepo, Docker Compose, CI (lint, typecheck, unit, integration against real Postgres, Playwright smoke).
- DB: tenants, users, memberships, roles, permissions, teams, invitations, sessions, audit_log, outbox_events, field_definitions, activities, files, notifications, api_keys, plans, subscriptions, currencies, fx_rates, tax_rates.
- RLS + generated isolation tests.
- Auth: signup (creates user + tenant + Owner role + trial subscription), login, logout, email verify, password reset, magic link, Google/Microsoft OAuth, TOTP 2FA, invite teammates, accept invite, tenant switcher.
- Settings: organization profile (name, logo, base currency, time zone, fiscal year start), members & roles, teams, tax rates, currencies, API keys, audit log viewer, billing (Stripe Checkout/Portal), data export (JSON/CSV zip via worker), delete tenant (with confirmation + grace period).
- Platform admin: tenants list, plan/usage, impersonation (audited).
- Design system v1 + app shell + ⌘K palette + notifications center.
- Home dashboard: real activity feed and "getting started" checklist (no fake metrics).

### Phase 1 — CRM
- Objects: Companies, People (contacts), Deals, Pipelines + stages (multiple pipelines), Tasks, Notes. Custom fields on companies, people and deals (not on tasks and notes; amended 2026-12-24).
- Views: table, kanban (deals by stage, drag to move), calendar (tasks); saved/shared views; filters incl. custom fields.
- Record pages: header with key fields, inline edit, unified timeline, related records, files.
- Deal value in any currency; pipeline totals converted to tenant base currency. (2026-12-21: the first Deals slice shows totals per currency; conversion follows once an `fx_rates` source exists — DECISIONS A1.)
- CSV import with column mapping + dedupe (by email/domain), export.
- Duplicate detection and merge (people, companies).
- Events: `crm.deal.created/stage_changed/won/lost`, `crm.person.created`, etc.
- Dashboard widgets on real data: pipeline by stage, won/lost over time, deals by owner, activity count.
- Public API endpoints + webhooks for CRM objects.

### Later phases (outline; each gets a design pass)
2 Finance & Accounting (chart of accounts, double-entry journal, quotes→invoices→payments via Stripe, expenses, bills, multi-currency revaluation, tax reports, P&L, balance sheet, AR/AP aging) · 3 AI assistant v1 · 4 Projects (+time tracking → invoices) · 5 Support (email-to-ticket, SLAs, portal) · 6 Workflow automation builder · 7 HR (employees, leave, attendance, onboarding; payroll via per-country add-ons) · 8 Inventory (warehouses, stock moves, POs, valuation → ledger) · 9 Marketing (segments, campaigns, forms, lead scoring) · 10 Communication (chat, Gmail/Outlook sync, calendar) · 11 AI agents.

## 8. Quality bar (every phase)

- Tests: unit for domain logic (money, tax, permissions), integration against real Postgres for services (incl. RLS), Playwright E2E for the main user flows of the phase.
- Type-safe end to end; no `any` in services.
- Every mutation audited and emitting an event.
- Accessibility checks (axe in Playwright) on new screens.
- Seed script producing a realistic demo tenant (clearly a demo tenant, not shown to real tenants).
- Phase ends with a demo walkthrough of the running app.

## 9. Calls I made (check these)

- Name "Orbit" as placeholder; indigo accent; Geist fonts.
- 14-day trial without card; read-only (not deleted) on non-payment.
- Shared-DB + RLS tenancy (dedicated DB for big tenants later).
- pg-boss on Postgres for jobs instead of Redis at first.
- Better Auth over hosted auth (Clerk/Auth0) to avoid per-user fees and keep data in our DB.
- CRM before Finance; AI assistant as Phase 3, after there is real data to act on.
- Hosting deferred: Docker images, any container host; decided before first deploy.

### Calls from the builder review

- **Companies & People live in `core`, not CRM** (as a shared "Directory"). Every module (Finance, Support, Marketing, Projects) needs customers and contacts, and a tenant may buy Finance without CRM. CRM adds deals, pipelines and sales-specific fields on top. Avoids migrating the most central tables later.
- **Record scope**: every scoped record has exactly one `owner_id` (user). Users can belong to many teams. "Team" scope = records owned by anyone sharing at least one team with the user. When a member is removed, an admin must reassign their records (bulk reassign UI; default reassign target = the admin doing the removal). Scope is enforced in the service/query layer (one shared `scopeFilter()` used by lists, views, export, search and AI tools); tenancy alone is enforced in RLS.
- **Custom fields in Phase 1**: simple types only (text, long text, number, currency, date, datetime, boolean, single select, multi select, email, phone, URL, user). Relation/lookup fields come with custom objects later.
- **Scale target**: year 1 ≈ 1,000 tenants; largest tenant ≈ 200 users, 500k people, 2M activities. At this size JSONB without an index for custom-field filters (amended 2026-12-24, still to be measured) and Postgres FTS for ⌘K are sufficient. No partitioning yet; `activities`, `audit_log` and `outbox_events` use time-ordered UUIDv7 keys and a `created_at` column so they can be partitioned by month later without a schema change. Tables and CSV import use server-side pagination and chunked (1k rows) background processing.

## 10. Left to the builder

- Exact library versions, folder naming inside modules, component internals.
- Embedding provider choice.
- Exact color values within the stated direction (contrast-checked).
- Pagination style (cursor recommended), API error format details (RFC 9457 problem+json recommended).
- CI provider (GitHub Actions assumed if repo is on GitHub).
