# Custom fields (0B-f, part 1) — implementation plan

Issue: #12 (this plan covers custom fields only; audit-log viewer, tenant export/delete and FX job stay in #12 for later plans).
Spec: `docs/specs/2026-12-16-business-os-design.md` §5 "Records & custom fields", §7 Phase 1 decisions ("simple types only"). Design system §6.8.

## Goal

An admin can add fields of their own to Companies and People (for example "Account tier: Gold/Silver", "Contract end date"). Users fill them in on the Directory forms and see them on record pages. Values are validated on the server against the field definitions.

## Scope

In: definitions per object type (`company`, `person`), the 12 simple types already in the `field_definitions.type` enum (`text`, `long_text`, `number`, `money`, `date`, `datetime`, `boolean`, `select`, `multi_select`, `email`, `url`, `phone`), required flag, select options, ordering, archive/restore of a definition, server validation, settings UI, Directory forms and record pages.

Out (later): `user` field type, filtering/sorting by custom fields in list views (needs a GIN index plan), relation/lookup fields, custom objects, per-field permissions, import mapping.

## Rules (decided here, within the approved spec)

- **Key**: generated from the label at creation (`account_tier`), lower snake case, unique per tenant + object type, **immutable**. Values are stored in `custom_fields` jsonb under this key.
- **Type is immutable** after creation (changing type would break stored values). To change type: archive and create a new field.
- **Archive, not delete**: archiving hides the field from forms and record pages; stored values stay and come back on restore. No hard delete in this plan.
- **Select options**: `{ options: [{ value, label, archived? }] }`; `value` is generated like the key and immutable; the label is editable; options can be added and archived, never removed. Max 100 options.
- **Validation on write** (create/update of a company or person):
  - unknown keys → ValidationError on `customFields.<key>`;
  - archived field keys → the existing value is kept, a new value is rejected;
  - `required` is enforced on create, and on update only if the key is sent;
  - `null` clears a value.
  - Value shapes: text ≤ 1 000 chars; long_text ≤ 10 000; number finite, optional `{min,max}` in options; money `{ amount: string (integer minor units), currency: ISO-4217 code enabled for the tenant }`; date `YYYY-MM-DD`; datetime ISO-8601 with offset; boolean; select = one active option value; multi_select = array of distinct active option values (≤ 50); email/url/phone via the contact helpers from #25.
- **Limits**: ≤ 100 active definitions per tenant per object type. The existing 16 KB `customFields` cap stays.
- **Permission**: new `org.field.manage` (owner/admin hold it through `*`; not granted to member/viewer, so no backfill migration is needed). Reading definitions needs only the object's read permission.
- **Audit + events**: definition create/update/archive/restore are audited (`field.*`) and emit `CUSTOM_FIELD_CHANGED`.

## Tasks

### F1 — Schema and definitions service (engineer, TL lane; the only migration lane this wave)

Files: `packages/db/src/schema/settings.ts` (field_definitions additions), migration `0015_custom_fields`, `packages/core/src/custom-fields/**` (new), `packages/core/src/rbac/permissions.ts` (one line), `packages/core/package.json` exports, tests.

- Add columns: `help_text text null`, `position integer not null default 0`, `archived_at timestamptz null`, `updated_at timestamptz not null default now()`. Grants: app SELECT/INSERT/UPDATE only (no DELETE), worker SELECT. RLS is already forced (verify in the migration test).
- `packages/core/src/custom-fields/`:
  - `definitions.ts`: `listFieldDefinitions(ctx, { objectType, includeArchived? })`, `createFieldDefinition`, `updateFieldDefinition` (label, help text, required, options, position only), `archiveFieldDefinition`, `restoreFieldDefinition`, `reorderFieldDefinitions(ctx, { objectType, ids })`. All through `defineMutation`/`defineQuery`.
  - `validate.ts`: `buildCustomFieldsSchema(defs, { mode: "create" | "update", currencies })` returns a zod schema implementing the rules above. Pure function, no DB.
  - `keys.ts`: `toFieldKey(label, existingKeys)` (slug + numeric suffix on collision).
- Tests: unit for `validate.ts` and `keys.ts` (every type, required, archived, unknown key, limits); int for the definitions service (RLS isolation, permission checks, immutable key/type, archive/restore, 100-field limit).

### F2 — Directory integration (engineer, same lane, after F1)

Files: `packages/modules/directory/src/**` and its tests only.

- On `createCompany`/`updateCompany`/`createPerson`/`updatePerson`, load the definitions for the object type in the same transaction and validate `customFields` with `buildCustomFieldsSchema`. Merge on update (send only changed keys; `null` clears).
- `getCompany`/`getPerson` return `customFields` unchanged (the UI renders them with the definitions).
- Int tests: valid values saved; unknown key, wrong type, archived field, required missing → ValidationError on the right path; another tenant's definitions never apply.

### F3 — Settings UI "Custom fields" (junior: Razeen; after F1 is merged)

Files: `apps/web/src/app/(app)/settings/custom-fields/**`, `apps/web/src/components/settings/custom-fields-view.tsx`, one line in `settingsNav`, `settings.customFields.*` keys in `en.ts`, e2e `apps/web/e2e/custom-fields.spec.ts`.

- Page `/settings/custom-fields`, guarded by `org.field.manage`. `Tabs`: Companies | People.
- Table: Label, Type, Required, Status; row menu Edit / Archive / Restore; up/down buttons for order (no drag-and-drop).
- "New field" dialog: Label, Type (`Select`, disabled when editing), Help text, Required, and for select types an options editor (add / rename / archive an option).
- Same patterns as the tax-rates settings page and `docs/design/directory-screens.md` §3 (form errors, focus, toasts, Undo on archive).
- e2e: create a text and a select field; edit a label; archive and restore; a Viewer cannot open the page; axe clean.

### F4 — Custom fields on Directory screens (junior: Hinan; after F2 and #33 are merged)

Files: `apps/web/src/components/custom-fields/**` (new: `CustomFieldInput`, `CustomFieldValue`), and the Directory forms / record pages from #31–#33.

- One input per type using `@orbit/ui` (`Input`, `Select`, `Combobox`, `CheckField`, date input), wired to `FormField` with errors from `fieldErrors["customFields.<key>"]`.
- Record pages: a "Custom fields" section in the Details card after the core fields; the read view shows formatted values ("—" when empty); edit in place with the rest of the card.
- e2e: with a select and a date field defined, create a company with values, see them on the record page, edit one.

## Order and owners

```
F1 (engineer) ──► F2 (engineer) ──► F4 (Hinan, also needs #33)
      └────────► F3 (Razeen, after #17 and PR #35)
```

Ashiq: #25 (contact helpers) is used by `validate.ts` for email/url/phone. If #25 is not merged when F1 starts, F1 uses inline zod with `TODO(#25)`, as the Directory did.

## Done when

- `pnpm check` green; security review of F1+F2 (RLS, permissions, validation as a trust boundary); reviewer on F3/F4.
- ARCHITECTURE, CHANGELOG, TASK_TRACKER, PROJECT_STATUS updated; a #12 comment lists what remains.
