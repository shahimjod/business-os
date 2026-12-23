# Drift report — binding spec vs code (2026-12-23)

Design checked: `docs/specs/2026-12-16-business-os-design.md` (PRD + architecture, binding).
Code checked: `develop` at the merge of PR #95. Phases in scope: 0A (built), 0B (not started), 1 (in progress: Directory, CRM Deals).
Method: each spec requirement was matched against the schema, services, routes and UI by search. Only differences are listed; matching parts are not.
Manager summary: `docs/team-reports/2026-12-23-drift-summary-for-manager.md`.

## docs/specs/2026-12-16-business-os-design.md

*   **[High] Missing implementation**: removing a member does not reassign their records.
    *   Design: spec:197 "When a member is removed, an admin must reassign their records (bulk reassign UI; default reassign target = the admin doing the removal)".
    *   Code: `packages/modules/org/src/members/service.ts` `removeMember` only puts `reassignToUserId` in the `org.member.removed` event; `apps/worker` registers no event handlers. `companies`, `people`, `deals` keep `owner_id` = the removed user.
    *   Priority: the removal screen asks "Reassign their records to" and then does nothing, so records end up owned by someone who cannot see them.
    *   Proposed action: Code change (in progress: branch `fix/member-reassign-records`, reassigns synchronously in the same transaction).

*   **[High] Missing implementation**: CRM Tasks and Notes objects, and the calendar view for tasks, do not exist.
    *   Design: spec:162 "Objects: Companies, People (contacts), Deals, Pipelines + stages (multiple pipelines), Tasks, Notes"; spec:163 "calendar (tasks)".
    *   Code: no `tasks` or `notes` table in `packages/db/drizzle/*.sql` (tables found: companies, people, deals, pipelines, pipeline_stages, activities, …); no calendar route under `apps/web/src/app/(app)`.
    *   Priority: Phase 1 cannot close without them, and the "activity count" widget and the unified timeline both wait on them.
    *   Proposed action: Code change (needs a plan; not yet planned).

*   **[Medium] Intentional deviation**: Phase 0B features are not built: billing (Checkout/Portal, webhooks, trial end → read-only), plan entitlements, platform super-admin and impersonation, magic link, Google/Microsoft OAuth, TOTP 2FA, API keys, notifications center, tenant data export and delete-tenant, file attachments. The tables `files`, `notifications`, `api_keys`, `plans`, `subscriptions`, `fx_rates` do not exist.
    *   Design: spec:153, spec:155–158, spec:101, spec:105–110, spec:117–118.
    *   Code: `packages/db/drizzle/*.sql` has none of these tables; `apps/web/src/app/api` holds only `auth/`.
    *   Record: `docs/DECISIONS.md` 2026-12-16 "Phase 0 split into 0A (core) and 0B (billing, admin, API, 2FA, export, notifications)"; 2026-12-21 "billing provider must be re-decided before Phase 0B billing because Stripe is invite-only in India — open"; A4 "every tenant gets CRM until plan entitlements exist".
    *   Priority: recorded and scheduled, but paid launch (spec:58, after Phase 2) is blocked until it lands, and the billing provider is still undecided.
    *   Proposed action: Accept deviation (keep the 0B plan; decide the billing provider).

*   **[Medium] Missing implementation**: custom fields exist only for companies and people, not deals.
    *   Design: spec:162 "Custom fields on all".
    *   Code: `packages/core/src/custom-fields/types.ts:3` `FIELD_OBJECT_TYPES = ["company", "person"]`.
    *   Priority: tenants who track deal-specific data (contract type, source) have nowhere to put it.
    *   Proposed action: Code change.

*   **[Medium] Missing implementation**: list filters cannot filter by custom fields, and there is no GIN index on `custom_fields`.
    *   Design: spec:114 "Indexed via GIN; filterable in views"; spec:163 "filters incl. custom fields".
    *   Code: `apps/web/src/components/directory/filter-panel.tsx` and `parse-view.ts` have no custom-field filter; no `USING gin` in `packages/db/drizzle/*.sql`.
    *   Priority: custom fields can be stored and shown but not searched, which is the main reason to add them.
    *   Proposed action: Code change.

*   **[Medium] Missing implementation**: pipelines and stages can only be managed through the service, not the app.
    *   Design: spec:162 "Pipelines + stages (multiple pipelines)".
    *   Code: `packages/modules/crm/src/pipelines.ts` has 8 mutations (create, setDefault, archive, stage add/update/reorder/archive); no file under `apps/web/src` calls them.
    *   Priority: every tenant is stuck with the seeded default pipeline.
    *   Proposed action: Code change.

*   **[Medium] Missing implementation**: no duplicate detection and merge for people and companies.
    *   Design: spec:167 "Duplicate detection and merge (people, companies)".
    *   Code: no merge function in `packages/modules/**` (search: `mergeCompan|mergePerson|mergePeople`). Import dedupe only skips duplicates (DECISIONS 2026-12-22).
    *   Priority: imported and hand-entered contacts will pile up duplicates with no fix.
    *   Proposed action: Code change.

*   **[Medium] Missing implementation**: the ⌘K palette has commands only; no record search and no Postgres full-text index.
    *   Design: spec:119 "Postgres full-text across modules for ⌘K".
    *   Code: `apps/web/src/components/shell/command-registry.ts` holds static commands; no `to_tsvector`/`tsquery` in `packages/**`.
    *   Priority: users cannot jump to a company or deal by name.
    *   Proposed action: Code change.

*   **[Medium] Missing implementation**: no public REST API or outgoing webhooks for CRM objects.
    *   Design: spec:124 "`/api/v1/*` REST, OpenAPI generated from Zod schemas"; spec:170 "Public API endpoints + webhooks for CRM objects".
    *   Code: `apps/web/src/app/api` holds only `auth/`.
    *   Priority: a Phase 1 deliverable; it also needs API keys from 0B first.
    *   Proposed action: Code change (after 0B API keys).

*   **[Medium] Missing implementation**: CRM dashboard widgets and the CSV import wizard are not in the app yet.
    *   Design: spec:169 "Dashboard widgets on real data"; spec:166 "CSV import with column mapping + dedupe (by email/domain), export".
    *   Code: `apps/web/src/app/(app)/crm` holds only `deals/` (no `/crm` overview); `getCrmDashboard` and `importPeople` exist in the services, UI pending.
    *   Priority: planned and assigned (`docs/superpowers/plans/2026-12-22-crm-widgets-and-import.md`, Hinan A1–A3, Ashiq B1), so low risk of being forgotten.
    *   Proposed action: Code change (in progress).

*   **[Medium] Unexplained deviation**: the staging deploy is not running.
    *   Design: spec:58 "Phases 0–1 run locally and on a staging deploy with Stripe test mode".
    *   Code: no deploy in use. DECISIONS 2026-12-18 chose an Oracle Always Free staging server; the Technical Lead later postponed it, and the postponement is not written in `docs/DECISIONS.md`.
    *   Priority: nobody outside a developer machine can try the app, which matters for a pitch.
    *   Proposed action: Accept deviation (record the postponement and what restarts it in DECISIONS).

*   **[Low] Intentional deviation**: the record timeline is built from `audit_log`, not the `activities` table, which exists but is unused.
    *   Design: spec:115 "`activities` table (polymorphic …) … One timeline component".
    *   Code: `packages/core/src/kernel/audit-timeline.ts`; `activities` appears only in `packages/db/src/schema/kernel.ts`.
    *   Record: DECISIONS 2026-12-20 "Record activity timeline (from `audit_log`)"; 2026-12-22 "activity count = deal audit rows until Tasks/Notes write `activities`".
    *   Priority: fine until Tasks/Notes ship; then the timeline must merge both sources.
    *   Proposed action: Accept deviation.

*   **[Low] Intentional deviation**: the worker uses LISTEN/NOTIFY + polling, not pg-boss; CSV import runs as browser-driven chunks, not a background job.
    *   Design: spec:69 "pg-boss consumers"; spec:123 "Worker polls via pg-boss"; spec:199 "chunked (1k rows) background processing".
    *   Code: `apps/worker/src/outbox-dispatcher.ts`; no `pg-boss` dependency.
    *   Record: DECISIONS 2026-12-16 "Outbox dispatch uses LISTEN/NOTIFY + 2s poll … pg-boss remains the planned job runner"; 2026-12-22 "CSV import runs client-driven … pg-boss background job deferred".
    *   Priority: recorded; matters only once scheduled jobs (FX fetch, digests) are needed.
    *   Proposed action: Accept deviation.

*   **[Low] Intentional deviation**: event names use `directory.person.created`, not `crm.person.created`.
    *   Design: spec:168 "`crm.person.created`, etc."
    *   Code: `packages/modules/directory/src/events.ts:5`.
    *   Record: spec:196 "Companies & People live in `core`, not CRM (as a shared Directory)".
    *   Priority: naming only; spec:168 predates the Directory call.
    *   Proposed action: Design correction (update spec:168).

*   **[Low] Unexplained deviation**: Directory is a module (`packages/modules/directory`), not part of `core`.
    *   Design: spec:196 "Companies & People live in `core`, not CRM".
    *   Code: `@orbit/module-directory`; CRM depends on it.
    *   Priority: the intent (shared, not owned by CRM) is met; only the location differs.
    *   Proposed action: Design correction.

*   **[Low] Unexplained deviation**: some mutations write an audit row but emit no event.
    *   Design: spec:179 "Every mutation audited and emitting an event".
    *   Code: `packages/modules/directory/src/views.ts` (saved view create/update/delete: audit only); `directory.recordCompanyExport` / `recordPersonExport` in `packages/modules/directory/src/service.ts` (audit only).
    *   Priority: no consumer needs these events today; webhooks would miss them later.
    *   Proposed action: Code change (small), or a Design correction listing the exceptions.

*   **[Low] Missing implementation**: no per-user time zone; the data table is not virtualized.
    *   Design: spec:122 "tenant + user time zone"; spec:143 "data table (virtualized, inline edit, column config)".
    *   Code: `tenants.time_zone` exists (`packages/db/src/schema/tenancy.ts`); no user time-zone column in `packages/db/src/schema/auth.ts`; no virtualization in `packages/ui/src/components/data-table.tsx` (lists are server-paginated).
    *   Priority: pagination keeps lists fast today; the user time zone matters once users span regions.
    *   Proposed action: Code change (later).

Not checked: RLS policy text per table, the marketing/pricing pages, accessibility on every screen, and the AI layer (Phase 3, not started).
To make future checks cheaper: spec §7 Phase 1 lines could name their plan files and owning PRs.
