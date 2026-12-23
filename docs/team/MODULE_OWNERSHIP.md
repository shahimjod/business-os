# Module ownership

**Status: proposal — not approved.** Assignments below are recommendations from the roadmap and dependency analysis; they become binding only when the Technical Lead approves them and records skills and capacity in `TEAM_STRUCTURE.md`.

## Rules

1. Every module has exactly one owner. Others contribute through PRs the owner reviews.
2. Shared areas are owned by the Technical Lead: `packages/core`, `packages/db` (schema, migrations, `rls.sql`), `packages/ui`, the `apps/web` shell (`components/shell`, layouts, `next.config.ts`, `lib/auth.ts`), root config, CI. Changes there need Technical Lead review (`.github/CODEOWNERS`).
3. A module owner changes only their module folder, their `apps/web` routes, and their tests. Anything else: open an issue and tag the owner of that area.
4. Cross-module calls go through the other module's `service.ts` / `events.ts` only (spec §6.1).

## Dependency map

```
Phase 0A core (done, merging) ──┬── 0B-a Billing + entitlements (Stripe) ──► gates every paid module
                                ├── 0B-b Auth extras: OAuth, magic link, TOTP 2FA
                                ├── 0B-c API keys + /api/v1 + outgoing webhooks
                                ├── 0B-d Files (S3) + notifications (in-app, email digest)
                                ├── 0B-e Platform admin + impersonation (security-critical)
                                ├── 0B-f Export / delete tenant, audit-log viewer, custom-field UI, FX job
                                └── Directory: companies + people in core (spec §9)
                                        │
                     Phase 1 CRM ◄──────┤ (also needs custom fields, files, saved views)
                 Phase 2 Finance ◄──────┘ (also needs Stripe from 0B-a)
Phases 3–11 (AI, Projects, Support, Automation, HR, Inventory, Marketing, Comms, Agents):
  each needs a design pass (spec §7) before any build; design work can run in parallel.
```

## Proposed allocation (for approval)

| Workstream | Proposed owner | Why | Shared-file risk |
|---|---|---|---|
| Core, db, ui, shell, CI, migrations ordering, integration | @shahimjod | Architecture stays with the Technical Lead | — |
| Directory (companies, people) → then Phase 1 CRM | one developer, continuous | Directory is the CRM's foundation; one owner avoids a hand-off | High: new tables in `packages/db`, lives in core |
| 0B-a Billing + entitlements → then Phase 2 Finance prep | one developer | Stripe and money/tax knowledge carries into Finance | Medium: webhook route, entitlement check in kernel |
| 0B-b Auth extras + 0B-d Files/notifications | one developer | Mostly `apps/web` + worker; few schema changes | High: `lib/auth.ts` (Technical Lead co-review) |
| 0B-c API keys / webhooks, 0B-e Platform admin, 0B-f | Technical Lead, or next free developer | Security-critical or cross-cutting | High |

Names go into this table once skills and capacity are known. Expected completion dates are set per issue once capacity is known — none are estimated here.

## High-risk integration areas

- **Migrations** — one migration per PR; numbering conflicts in `packages/db/drizzle/meta/_journal.json`. See `INTEGRATION_GUIDELINES.md`.
- **i18n catalog** `packages/core/src/i18n/en.ts` — single file; add keys only in your module's namespace, append-only.
- **Permissions** — each module registers its own `module.resource.action` strings; never edit another module's.
- **Shell nav** `apps/web/src/components/shell/nav-registry.ts` — one line per module; Technical Lead merges.
