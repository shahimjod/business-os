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

Team: one Technical Lead + three junior developers (Hinan, Ashiq, Razeen), 5–7 h per working day each. Juniors take well-patterned feature work on top of the existing kernel; everything security-critical or schema-defining stays with the Technical Lead.

| Workstream | Owner | Junior's part | Technical Lead's part |
|---|---|---|---|
| Directory: companies + people (#13) → Phase 1 CRM | **Hinan** | Services (via `defineMutation`), list/detail/form screens, tests, then CRM screens | Schema design + migration, permissions, review |
| Demo tenant seed (#6) → 0B-f audit-log viewer + custom-field UI (#12, UI parts) | **Ashiq** | Seed script, walkthrough doc; viewer and custom-field screens over existing queries | Any new query/permission, export/delete-tenant and FX parts of #12 |
| 0B-d notifications (in-app) and files UI (#10) | **Razeen** | Notification list/badge UI, mark-read, email-digest template; upload/download UI | S3 key scoping, signed URLs, worker job design, schema + migration |
| Core, db, ui, shell, CI; auth extras (#8), API keys/webhooks (#9), platform admin (#11), billing (#7), security (#3, #4), invite-aware signup (#5) | **@shahimjod** | — | All |

### First week (onboarding)

1. Accept the repo invitation; set up locally (`DEVELOPER_ONBOARDING.md`); run `pnpm check` green.
2. Read `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/team/DEVELOPMENT_STANDARDS.md`.
3. One small starter issue each (S size, Technical Lead review) — proposed: Hinan #16, Ashiq #6, Razeen #17 — then the first slice of the workstream above once its plan is approved.

Expected completion dates are set per issue after each plan is written — none are estimated here.

## High-risk integration areas

- **Migrations** — one migration per PR; numbering conflicts in `packages/db/drizzle/meta/_journal.json`. See `INTEGRATION_GUIDELINES.md`.
- **i18n catalog** `packages/core/src/i18n/en.ts` — single file; add keys only in your module's namespace, append-only.
- **Permissions** — each module registers its own `module.resource.action` strings; never edit another module's.
- **Shell nav** `apps/web/src/components/shell/nav-registry.ts` — one line per module; Technical Lead merges.
