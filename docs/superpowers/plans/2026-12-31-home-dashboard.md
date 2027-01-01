# Home dashboard, module menu and task calendar: design and plan

**Goal:** Home shows deals, charts, tasks and recent activity; the sidebar becomes a menu with one drop-down per module; tasks can be managed from the calendar.

**Approved by the Technical Lead on 2026-12-31:** drawing `docs/design/home-dashboard-mockup.html` ("Build it"), then the calendar request (add, edit, complete, delete, open the record).

**Tech:** existing services only; Recharts (MIT) is the one new package. No migration.

## Decisions

- Data: one `getCrmDashboard` call feeds the two cards and all charts (default pipeline). Tasks: `listTasks`. Activity: audit rows with `org.audit.read`.
- Money is never added across currencies: one currency at a time, the organization's base currency first; other currencies are named beside it.
- No Sales, To collect or Overdue card until Finance has the read function.
- Chart type, measure and which charts are shown are kept in the browser (`localStorage`), no database change. They hold no business data.
- Recharts is loaded only on Home, after the page itself. Every chart has a Table view.
- Effects start from React Bits (MIT + Commons Clause): SpotlightCard and CountUp, shortened, without the `motion` package; list entry animation in CSS. All off with reduced motion.
- Menu: one open module at a time, follows the current page. "+" on Companies, People, Deals list and Tasks.
- "Set up Orbit" and the figures strip leave Home.
- New task from anywhere: the task form gets a record picker when no record is given, because a task always belongs to a company, person or deal.
- Delete on the calendar is the existing Archive: the task leaves all lists, its history stays.

## Tasks

- [x] 1. Menu: `components/shell/{nav-registry,sidebar}`; tests: permission filter, current page (longest match), palette pages, "+" only with the right.
- [x] 2. Task form: `components/crm/task-dialog` with record picker and preset date; `?new=1` on `/crm/tasks`; `components/crm/task-menu` shared by list and calendar.
- [x] 3. Calendar: "+" per day, menu per task (open record, done or reopen, edit, archive).
- [x] 4. Home data helpers `components/home/home-data.ts`: currencies, totals, change, running total, average; stored choices parser. Unit tests with two currencies, empty data, zero last month, broken stored text.
- [x] 5. Home screens `components/home/*` and `app/(app)/page.tsx` with a skeleton per part.
- [x] 6. Activity page `/activity`: `readAuditFeed` in core with keyset pages; integration tests for permission, paging and another tenant.
- [ ] 7. e2e (menu, Home, calendar, activity, 375 px, light and dark, axe), reviews, documents, PR.

## Review focus

- A Member with "own" scope sees only own deals in every card and chart.
- An organization with two currencies: no mixed sum, the switch changes card and chart together.
- No pipeline, no deals, or no deal right at all: Home still renders.
- A changed cursor in the activity address shows the first page, no error.
- Another organization in a second tab: a calendar change goes to the shown organization or is refused.
