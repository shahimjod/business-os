# Business OS — Vision, Research & Recommendations (v0.1, draft for approval)

Working name: **Orbit** (placeholder — rename anytime). Date: 2026-12-16. Status: **awaiting approval, no code written.**

---

## 1. Product vision

**One company, one data graph, one AI.** Every module (CRM, Finance, HR, Projects, Inventory, Support, Marketing, Communication) writes to one shared model of people, companies, money, work and time. The AI assistant reads and acts across all of it, under the same permissions as the user.

Why this wins against the incumbents:

- Zoho grew by building ~55 separate apps. They look and behave differently, and data syncs between them rather than living together.
- Salesforce and HubSpot are strong at the front office but sell finance, HR and inventory through partners or add-ons.
- Odoo has the single database, but its UI is dated and its AI is bolted on.

The opening: **Odoo's unified data + Linear/Attio-grade UX + AI as a native layer, not a sidebar add-on.**

Target customer (my default, to confirm): small and mid-size businesses, 10–500 employees, who outgrow spreadsheets plus 6–10 disconnected SaaS tools.

## 2. Competitor analysis

| | Strength to learn from | Weakness to exploit |
|---|---|---|
| **Zoho One** | Huge breadth, low price per user, one bundle price | Inconsistent UX across apps, steep learning curve, data duplicated between apps |
| **Odoo** | Modular monolith on one Postgres DB; strong accounting & inventory; install only the apps you need | Dated UI, Python/XML customization is heavy, AI is shallow |
| **Salesforce** | Custom objects/fields, workflow builder, permission model, AppExchange ecosystem | Very expensive, complex admin, needs consultants |
| **HubSpot** | Best onboarding and UX, free tier funnel, unified contact timeline | Gets expensive fast, weak ERP (finance/inventory/HR) |
| **Attio / Twenty** (modern CRMs) | Flexible data model, fast keyboard-first UI, AI summaries as first-class UI | CRM-only; no back-office |

### Features worth taking

- **Unified record timeline** (HubSpot): every email, call, invoice, ticket, task on one person/company page.
- **Custom objects & fields** (Salesforce/Attio): tenants extend the model without code.
- **App-per-module install** (Odoo): tenant turns modules on/off; pricing follows.
- **Visual workflow automation** (Salesforce Flow / Zoho Flow): trigger → conditions → actions, across modules.
- **Double-entry ledger at the core** (Odoo): every sale, purchase, payroll and stock move posts real journal entries.
- **Command palette + keyboard-first** (Linear): ⌘K for every action.
- **Saved views** (Attio/Airtable): table, kanban, calendar, timeline over any object, with filters, shareable.
- **Client portal** (Zoho/Odoo): customers see invoices, tickets, projects.

## 3. Design direction

Reference read: the [gitreverse Zoho design analysis](https://gitreverse.com/designs/zoho-com) describes Zoho as square-edged, black/red/white, flat, border-based depth, minimal motion. That suits a marketing site. It is not what people want to live in eight hours a day.

**Recommended direction: "Calm density."** Restraint of Linear/Attio, warmth of HubSpot.

- **Neutral-first UI**: warm gray scale; one brand accent (deep indigo `#4F46E5`-family, to be tuned) used only for primary actions, focus and selection. Semantic colors for status (success/warn/danger/info), each tested for WCAG AA in light and dark.
- **Light and dark as equals**, built from tokens from day one.
- **Typography**: Geist Sans for UI, Geist Mono for numbers/IDs (tabular figures for money columns). Scale 12/13/14/16/20/24/32. Default UI text 14px — dense but readable.
- **Layout**: app shell = slim left rail (modules) + contextual sidebar + main canvas + optional right panel (record details or AI assistant). 4px spacing grid. Radius 6–8px (softer than Zoho, not bubbly).
- **Depth** from 1px borders and subtle surface steps; shadows only for floating layers (menus, dialogs, popovers).
- **Motion**: 120–200ms ease-out for UI, spring for panels and drag-drop; respect `prefers-reduced-motion`. Micro-interactions: optimistic updates, inline edit, skeleton loading, toast with undo.
- **Signature elements**: ⌘K palette, AI panel that can be summoned on any record, inline "ask about this" on charts and tables.

## 4. Architecture

### 4.1 Shape: modular monolith, not microservices

One deployable app, one Postgres database, strict module boundaries in code. Each module owns its tables and exposes a service interface; modules talk via that interface or domain events, never each other's tables. This is how Odoo scales to thousands of companies, and it lets a small team ship. Any module can be extracted into a service later if load demands it.

### 4.2 Layers

```
apps/web            Next.js UI (App Router, server components)
apps/worker         background jobs: workflows, emails, AI agents, imports, scheduled tasks
packages/core       shared kernel: tenancy, auth/RBAC, records, custom fields, activity timeline,
                    files, audit log, events (outbox), notifications, search
packages/modules/*  crm, finance, accounting, hr, projects, inventory, support, marketing, comms
packages/ai         assistant, agent runtime, tool registry (each module registers tools)
packages/ui         design system (tokens, components)
packages/db         schema, migrations
```

### 4.3 Multi-tenancy

- Shared database, `tenant_id` on every tenant-owned row.
- **Postgres Row-Level Security** enforces isolation in the database, so an app bug cannot leak another tenant's data. App sets `app.tenant_id` per transaction.
- Users can belong to several organizations (switch in UI).
- Upgrade path: large tenants can be moved to a dedicated database later.

### 4.4 Security baseline

- Auth: email+password (argon2), magic link, OAuth (Google/Microsoft), TOTP 2FA, SSO/SAML later for enterprise tier.
- RBAC with roles + per-module permissions + record-level rules (own / team / all).
- Audit log for every write, append-only.
- Session cookies (httpOnly, SameSite), CSRF protection, rate limiting, input validation (Zod) at every API boundary, secrets in env only.
- AI agents act **as the user**: same permissions, every tool call logged, destructive actions require human confirmation.

### 4.5 Events & automation

- Every domain change writes an event to an **outbox table** in the same transaction (e.g. `invoice.paid`, `deal.won`).
- Worker consumes events → runs workflows, webhooks, notifications, search indexing, AI triggers.
- Workflow engine: trigger (event or schedule) → conditions → actions (any module's registered actions). Stored as JSON, edited in a visual builder.

### 4.6 APIs

- Internal: typed server actions / tRPC-style calls from the UI.
- Public: versioned REST (`/api/v1`) with OpenAPI spec, API keys per tenant, outgoing webhooks. Same service layer as the UI, so no feature drifts.

### 4.7 AI layer

- Claude API (claude-sonnet-5-5 default for assistant; claude-haiku-5-5 for cheap classification/summaries; claude-opus-5-5 for complex agent plans).
- **Tool registry**: each module exposes typed tools (`crm.searchDeals`, `finance.createInvoiceDraft`, …). The assistant only sees tools the user has permission for.
- **Retrieval**: pgvector in the same Postgres for semantic search over records, emails, docs (tenant-scoped by RLS).
- Agents (later phases): background agents triggered by events — e.g. "triage new ticket", "chase overdue invoices", "qualify inbound lead" — always with a review queue before external actions (sending email, posting payments).

## 5. Recommended technology stack

| Concern | Pick | Why |
|---|---|---|
| Language | **TypeScript** end-to-end | One language for UI, API, workers, AI tooling; largest hiring pool |
| Monorepo | pnpm + Turborepo | Module packages with enforced boundaries |
| Web | **Next.js 16** (App Router, React 19) | SSR, server actions, mature ecosystem |
| DB | **PostgreSQL 17** + pgvector | RLS for tenancy, JSONB for custom fields, FTS, vectors — one system |
| ORM | **Drizzle** | SQL-close, supports RLS policies in migrations, fast |
| Auth | **Better Auth** (organizations, 2FA, OAuth, passkeys plugins) | Self-hosted, multi-org built in, no per-user vendor fee |
| Jobs | **pg-boss** (Postgres queue) → BullMQ/Redis if load demands | Fewer moving parts at start |
| Cache / realtime | Redis (later); SSE/WebSockets for live updates | |
| Files | S3-compatible (MinIO locally, R2/S3 in prod) | |
| UI | Tailwind CSS v4 + shadcn/ui (Radix) + own tokens | Accessible primitives, fully ownable |
| Tables/forms | TanStack Table, React Hook Form + Zod | Dense data grids, shared validation with API |
| Charts | Recharts (or visx for custom) | |
| Motion | Motion (Framer Motion) | |
| Email | React Email + SMTP provider (Resend/SES) | |
| Testing | Vitest (unit/integration against real Postgres), Playwright (E2E) | |
| Local dev | Docker Compose (Postgres, MinIO, Mailpit) | |
| Deploy | Docker images; any container host (Fly/Railway/AWS ECS) | No vendor lock-in |

Alternatives considered:

- **Python/Django** (Odoo-like): great admin and ORM, but two languages (Python + TS frontend) and weaker shared typing with the UI.
- **NestJS API + separate React SPA**: cleaner backend separation, but more boilerplate and two deployables from day one.
- **Building on Open Mercato / Twenty / Frappe**: faster start, but you inherit their data model, license constraints (copyleft licenses on some) and design limits. Fine for learning, not for owning the product.

## 6. Module plan & phased roadmap

Honest scope note: Zoho and Odoo are the work of thousands of engineer-years. We build **depth first, breadth second** — each phase ships real, usable features on the shared core.

| Phase | Deliverable |
|---|---|
| **0 — Foundation** | Monorepo, design system, app shell, auth (signup, login, 2FA, invites), organizations + RLS tenancy, roles/permissions, audit log, settings, ⌘K palette |
| **1 — CRM** | Contacts, companies, deals pipeline (kanban), activities/tasks, notes, unified timeline, custom fields, saved views, CSV import |
| **2 — Finance & Accounting** | Chart of accounts, double-entry ledger, products/price lists, quotes → invoices (PDF, email), payments, expenses, multi-currency, tax rules, P&L / balance sheet / AR aging |
| **3 — AI assistant v1** | Chat panel, tool registry over CRM + Finance, semantic search, record summaries, draft emails |
| **4 — Projects** | Projects, tasks, kanban/list/timeline, time tracking → billable to invoices |
| **5 — Support** | Shared inbox → tickets, SLAs, canned replies, customer portal, AI triage |
| **6 — Workflow automation** | Visual builder, event triggers, cross-module actions, webhooks |
| **7 — HR** | Employees, departments, leave, attendance, onboarding checklists; payroll later (country-specific) |
| **8 — Inventory** | Warehouses, stock moves, purchase orders, vendors, valuation posting to ledger |
| **9 — Marketing** | Segments, email campaigns, forms, lead scoring |
| **10 — Communication** | Team chat/channels, email sync (Gmail/Outlook), calendar, notifications center |
| **11 — AI agents** | Background agents on events, review queues, agent audit trail |

Each phase ends with: migrations, tests (unit + E2E on the key flows), seed data, and a demo walkthrough.

## 7. Decisions needing your input

1. ~~Who is it for~~ **Decided: commercial SaaS sold to other companies.** Implications added to Phase 0: self-serve signup + free trial, subscription billing with per-module plans and seat limits, entitlement checks in every module, platform super-admin console (tenants, plans, impersonation with audit), usage metering, tenant data export and deletion (GDPR-style).
   - **Decided: global, English-first.** Implications: Stripe Billing for subscriptions (and Stripe for customer invoice payments); configurable tax engine (rate tables, VAT/GST/sales tax, tax-inclusive/exclusive, reverse charge flag), no hardcoded country rules; multi-currency with daily FX rates, money stored as integer minor units + ISO 4217 code; i18n-ready strings and locale-aware number/date formatting from day one (English only at launch); timezone per user and per tenant; payroll deferred to per-country add-ons.
2. **Product name & brand color** (placeholder: Orbit, indigo).
3. **Hosting** preference (cloud provider, or self-hosted for customers too).
4. **Phase order** — is CRM → Finance first right, or does your business need a different module first?

## Sources

- [gitreverse — Zoho design analysis](https://gitreverse.com/designs/zoho-com)
- [SaaSUI — Attio](https://www.saasui.design/application/attio), [SaaSUI — Twenty](https://www.saasui.design/application/twenty)
- [SaaS dashboard design trends 2026 (DEV)](https://dev.to/thekitbase/saas-dashboard-design-trends-in-2026-with-examples-121m)
- [AdminLTE — SaaS dashboard examples](https://adminlte.io/blog/saas-dashboard-design-examples/)
- [Marmelab — Open source CRM benchmark 2026](https://marmelab.com/blog/2026/01/09/open-source-crm-benchmark-2026.html)
- [Open Mercato (DEV)](https://dev.to/tkarwatka/i-got-tired-of-building-erp-infrastructure-from-scratch-so-i-open-sourced-it-2i29)
- [NocoBase — most-starred open-source ERP/CRM](https://www.nocobase.com/ja/blog/top-10-most-starred-open-source-erp-and-crm-on-github)
