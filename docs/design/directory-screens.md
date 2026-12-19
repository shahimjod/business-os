# Directory screens: design spec (H1–H3)

Issues: #31 (companies list), #32 (company page), #33 (people). Backend: `@orbit/module-directory` (merged in #29).
> **2026-12-20:** §2 is extended and §4 is replaced by [`docs/superpowers/specs/2026-12-20-module-pages-design.md`](../superpowers/specs/2026-12-20-module-pages-design.md) (Zoho-style list and record pages, pending Technical Lead approval). Mockup: [`orbit-ui-mockup-v3.html`](orbit-ui-mockup-v3.html).
Visual mockup: [`orbit-ui-mockup-v2.html`](orbit-ui-mockup-v2.html) (Home + company page; follows the OS light/dark setting). The list layout is in §2 below and the older [`directory-mockup.html`](directory-mockup.html) (list frames only; its sidebar, tabs and record page are outdated). **Revised 2026-12-20** to the approved "unslop" direction (labeled sidebar, record page grid and activity timeline); where the mockup and this text differ, this text wins.

This spec applies the existing "calm density" design system (`docs/specs/2026-12-16-business-os-design.md` §6.8, `packages/ui/src/tokens.css`). It adds no new colors, fonts or components. Build every screen from `@orbit/ui` and the settings pages' patterns. Use tokens only: no raw hex, no new font sizes.

## 1. Navigation and routes

| Route | Screen | Issue |
|---|---|---|
| `/directory/companies` | Companies list | #31 |
| `/directory/companies/[id]` | Company page | #32 |
| `/directory/people` | People list | #33 |
| `/directory/people/[id]` | Person page | #33 |

- Sidebar (app shell, built by the Technical Lead before #31): one labeled 232px sidebar, no icon rail. **Home** as a top-level item (no label), then the groups **Directory** with **Companies** (`directory.company.read`) and **People** (`directory.person.read`) (each with its count from #39, hidden until that ships); **Organization** with **Settings**. Section labels sit 24px above and 8px below their items; rows are 32px; the active row is `bg-surface-2` plus a 1px inset hairline, not a color block. A group is hidden when none of its items is allowed. Hinan does not edit the shell.
- No Companies/People tabs: the sidebar already switches between them.
- Search text lives in the URL (`?q=acme`, `?archived=1`). A shared or reloaded link shows the same list.

## 2. List page (companies; people is the same layout)

```
┌ PageHeader ─────────────────────────────────────────────── [+ New company] ┐
│ Companies                                                                   │
│ Organizations you sell to, buy from or work with.                           │
│ [Search companies…           ]   [ ] Show archived                          │
├ DataTable ─────────────────────────────────────────────────────────────────┤
│ Name                      Domain         Industry        Created        ⋯   │
│ (AC) Acme Ltd             acme.com       Manufacturing   12 Dec 2026    ⋯   │
│ (NW) Northwind  Archived  northwind.io   Logistics       3 Dec 2026     ⋯   │
├ footer ────────────────────────────────────────────────────────────────────┤
│ Showing 50 companies                                       [Load more]      │
└────────────────────────────────────────────────────────────────────────────┘
```

**Header.** `PageHeader` (`apps/web/src/components/settings/page-states.tsx`) with title, one-line subtitle, and the primary button **New company** on the right. Hide the button when the user lacks `directory.company.create`.

**Toolbar.** One row: a search `Input` (left, max width 320px, leading `Search` icon, visible placeholder plus `aria-label="Search companies"`) and a `CheckField` **Show archived**. Search runs 300 ms after the user stops typing and updates `?q=`. Do not add a search button.

**Table.** `DataTable` with:
- `caption="Companies"` (screen readers only).
- No sorting: the backend orders by name. Pass `sort={null}` and a no-op `onSortChange`, and set `enableSorting: false` on columns.
- Cursor paging: pass `page={1}`, `pageSize={Math.max(rows.length, 1)}`, `total={rows.length}`, and a `footer` (new prop added for this): left `<span aria-live="polite">Showing {n} companies</span>`, right a secondary **Load more** button only when `nextCursor` is not null. Pass `footer={null}` when there are no rows (the empty state is enough). While loading the next page the button shows "Loading…" and is disabled. **Do not** set the table's `loading` prop while loading more: it replaces the rows already on screen with skeletons.

| Column | Content | Style |
|---|---|---|
| Name | `Avatar` with initials (24px) + name as a `<Link>` to the record page; `Badge` "Archived" after the name when archived | `font-medium`; the link is the row's only focus stop besides the menu |
| Domain | domain or "—" | `text-text-muted` |
| Industry | industry or "—" | `text-text-muted` |
| Created | date, "12 Dec 2026" | `text-text-muted`, `tabular-nums` |
| (actions) | `DropdownMenu` icon button `MoreHorizontal`, `aria-label="Actions for {name}"` | right-aligned, 32px hit area |

People list columns: **Name** (first + last), **Email**, **Job title**, **Company** (link to the company page; "—" if none), **Created**.

**Row states:** hover = `bg-surface-2`; keyboard focus inside a row (`:focus-within`) = the same fill plus the focus ring on the focused control; *selected* (reserved for bulk select later, `aria-selected`) = `bg-surface-2` plus a 1px inset hairline (`shadow-[inset_0_0_0_1px_var(--border)]`), the same look as the active sidebar row. Never a solid accent block.

Do not make the whole row clickable. The name link is the target, so keyboard and screen-reader users get one clear link per row and the menu stays a separate control.

**Row menu.** Items: **Open**, **Archive** (or **Restore** on archived rows). Show Archive/Restore only when the user can change this record (see §6).

**Archive = instant + Undo.** Archive applies at once. Then show a toast `Archived "Acme Ltd"` with an **Undo** `ToastAction` that calls `restore…`. No "Are you sure?" dialog: archiving is reversible. The row disappears unless "Show archived" is on.

**Empty states** (`EmptyState` through the table's `empty` prop):

| Case | Title | Description | Action |
|---|---|---|---|
| No records at all | No companies yet | Add the organizations you sell to, buy from or work with. | **New company** (if allowed) |
| Search has no match | No companies match "{q}" | Check the spelling, or search by website domain. | secondary **Clear search** |
| Only archived exist, toggle off | No active companies | Turn on "Show archived" to see archived ones. | none |

**Loading.** Add `loading.tsx` next to each `page.tsx` that renders the header plus `DataTable loading` with `pageSize={5}`, `total={0}` and `footer={null}` (five skeleton rows), so the layout does not jump.

## 3. New record dialog

`Dialog`, title **New company**, width 480px. Fields in this order, each in a `FormField` (visible label, hint below, error below wired with `aria-describedby`):

| Field | Control | Hint |
|---|---|---|
| Name (required) | `Input`, autofocus | — |
| Domain | `Input` | e.g. acme.com — https:// and www. are removed for you |
| Website | `Input type="url"` | Must start with http:// or https:// |
| Phone | `Input type="tel"` | — |
| Industry | `Input` | — |

People dialog: First name (required), Last name, Email (`type="email"`), Phone, Job title, Company (picker, §5).

- Footer buttons: **Cancel** (secondary), **Create company** (primary). While saving, the primary shows "Creating…" and both are disabled.
- Errors: field errors from `ActionResult.fieldErrors` under each field; a non-field error goes in `FormError` at the top of the dialog. After a failed submit, move focus to the first invalid field.
- Success: close the dialog, return focus to the **New company** button (`useReturnFocus`), toast `Created "Acme Ltd"`, the list refreshes.
- Never use a placeholder as the only label.

## 4. Record page (company; person is the same layout)

```
Companies / Acme Ltd
┌───────────────────────────────────────────────────────────────────────────┐
│ (AC)  Acme Ltd   Archived                        [Archive]  [Edit]         │
│       acme.com                                                             │
├─────────────────────────────────────────────┬─────────────────────────────┤
│ Details                                     │ Activity                     │
│ Domain      acme.com                        │ ● Sam Lee edited Phone       │
│ Website     https://acme.com                │   12 Dec 2026, 14:05         │
│ Phone       +44 20 7946 0000                │ ○ Jane Doe created Acme Ltd  │
│ Industry    Manufacturing                   │   12 Dec 2026, 09:12         │
│ Address     1 High St, London, GB           │                              │
│ Created     12 Dec 2026                     │                              │
├─────────────────────────────────────────────┤                              │
│ People  [3]                                 │                              │
│ Jane Doe                    jane@acme.com   │                              │
│ Sam Lee                     sam@acme.com    │                              │
└─────────────────────────────────────────────┴─────────────────────────────┘
```

- **Breadcrumb** above the header: `Companies / Acme Ltd` (`<nav aria-label="Breadcrumb">`, "Companies" is a link, the current page has `aria-current="page"`). No arrow characters in link text.
- **Header:** `Avatar` 40px with initials, name as `h1` (`text-xl font-semibold`), "Archived" `Badge` when archived, domain below as an external link (`target="_blank" rel="noopener noreferrer"`, `ExternalLink` icon `aria-hidden`, `aria-label` ends with "(opens in a new tab)"). Right side: exactly **one primary** button, **Edit**, and **Archive** (or **Restore**) as a secondary button. Archive applies at once with the Undo toast (§2). No `⋯` menu on the record page.
- **Body:** two columns at ≥1024px (left flexible, right 320px); one column below, Activity under the left column.
- **Details (left):** a label/value grid, `<dl>` with a **104px** label column (`text-text-muted`), each row separated by a hairline (`border-b border-border`, none on the last row), row height 36px, numbers and dates `tabular-nums`. Empty values show "—". Address is one line: line 1, line 2, city, region, postal code, country.
- **Edit:** clicking **Edit** turns the Details grid into the same form as the dialog (plus the address fields), with **Cancel** and **Save changes** at the bottom. Do not open a second dialog. Save sends only changed fields. On success: toast "Saved", back to read view, focus returns to **Edit**.
- **People (company page, left, under Details):** heading "People" with the count from `peopleCount` in a `Badge` (hide it when `null`). Rows: name (link to the person page from #33) and email, 44px rows. Empty: "No people linked to this company yet."
- **Activity (right):** a timeline of changes to this record, newest first, from the audit log (backend in its own PR, #40). Each entry: a dot, one sentence ("Sam Lee edited Phone"), time below in `text-text-muted tabular-nums`. The **newest** entry's dot is filled `--accent`; older dots are outlined (`border-border-strong`, transparent fill). Names are plain text, not bold. Who sees what: anyone who can open the record sees who changed which fields and when; old and new values show only to Admins and Owners. Empty: "No activity yet." Until the backend exists, leave the column out (do not fake it).
- **No tabs** on record pages (there are no Notes yet).
- **Person page:** header shows the full name; below it on its own line the job title, and on the next line the company as a link (skip lines that are null). No middle-dot strings. Details: Email (`mailto:` link), Phone (`tel:` link), Company, Job title, Created. Right column: Activity.
- **Not found:** call `notFound()` (as `settings/tax-rates/[id]` does). The server returns NotFound for records the user may not see, so the user never learns a hidden record exists.

## 5. Company picker (people dialog and person edit)

Use the existing `Combobox`. Load options once when the dialog opens: `listCompanies(ctx, { limit: 100 })` mapped to `{ value: id, label: name }`. The `Combobox` filters as you type. Label "Company", `emptyText="No companies found"`, and a way to clear the choice.

`shortcut:` only the first 100 companies (by name) are offered; when a tenant has more, switch to server-side search (needs an async Combobox).

## 6. Who sees Edit and Archive

The server enforces everything. The UI only hides controls the user cannot use, so nobody gets an error for a normal click.

- Read the user's grant scope for `directory.company.update` (and `archive`) from the request context.
- `all`: show for every record. `team`: show when `ownerId` is the user or a teammate. `own`: show only when `ownerId` is the user. No grant: never show.
- Put this in one helper in `apps/web/src/lib/` (e.g. `canChangeRecord(ctx, permission, ownerId)`), used by lists and record pages, with a unit test.
- If the server still answers NotFound on save (for example ownership changed meanwhile), show the toast "You can no longer edit this record" and refresh.

## 7. Rules for all screens

- **Tokens only:** colors from `tokens.css` via Tailwind classes (`text-text-muted`, `bg-surface-1`, `border-border`). Dark mode then works without extra code. Check both themes before the PR.
- **Text size:** 14px base; nothing under 12px. Dates and counts use `tabular-nums`.
- **Focus:** every interactive element shows the focus ring (`focusRing` from `@orbit/ui`). Dialogs trap focus and return it to their trigger.
- **Icons:** `lucide-react` only, `aria-hidden` when next to text; icon-only buttons need an `aria-label`.
- **Motion:** use the existing `orbit-transition` (120–200 ms). Nothing else animates.
- **Small screens:** wrap the table in `overflow-x-auto`; the toolbar wraps onto two lines; record pages go to one column.
- **Text:** all visible strings through `t()` with keys under `directory.*` in `packages/core/src/i18n/en.ts`.
- **Accessibility test:** every new page gets the axe check (`expectNoSeriousA11yViolations` in `apps/web/e2e/helpers`).

- **Dark mode buttons:** primary buttons always use `--accent` fill with `--accent-fg` text in both themes. `--accent-text` is for text and icons only, never a fill.
- **Not used:** monospace meta labels, middle-dot meta strings ("a · b"), arrow characters in link text.

## 8. Not in this round

Bulk select and bulk archive, column sorting and column settings, owner column and owner change UI, custom fields UI (#36, #37), import/export. (The activity column ships with #40 and stays hidden until then.) Each needs its own issue when the time comes.
