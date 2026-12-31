# Roadmap

Detail per phase lives in the spec (§7) and, once planned, in `docs/superpowers/plans/`.

**Order since 2026-12-31 (Technical Lead):** CRM (rest of phase 1) and Sales (quotes, invoices, payments, items; part of phase 2) are finished first. All other modules come later; their order does not change.

| Phase | Scope | Status |
|---|---|---|
| 0A | Core platform: monorepo, schema, RLS tenancy, money/tax, RBAC, mutation kernel, worker, auth/signup, members/teams, org settings, design system, shell, settings UI, CI | **done** (v0.1.0-phase0a, 2026-12-17) |
| 0B | Stripe billing + seats, platform admin + impersonation, API keys + `/api/v1` + webhooks, export/delete tenant, OAuth, magic link, TOTP 2FA, notifications, files/S3, audit viewer, custom-field UI, FX job | planned |
| 1 | CRM (Directory companies/people in core; deals, pipelines, tasks, notes, views, import, dedupe) — internal milestone | **in progress** (planned scope merged; open: create and assign tasks, then the row CRM-GAPS in `TASK_TRACKER.md`) |
| 2 | Finance & Accounting + launch readiness track → **paid public launch** | **in progress** since 2026-12-27 (books, accounts and journal with screens merged; tables for invoices and payments merged; Indian books in progress). India first, Saudi Arabia second |
| 3 | AI assistant v1 | planned |
| 4 | Projects | planned |
| 5 | Support | planned |
| 6 | Workflow automation | planned |
| 7 | HR | planned |
| 8 | Inventory | planned |
| 9 | Marketing | planned |
| 10 | Communication | planned |
| 11 | AI agents | planned |
