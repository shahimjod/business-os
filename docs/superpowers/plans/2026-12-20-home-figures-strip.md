# Home figures strip (UI) — plan

Follow-up to #39 (backend merged in PR #47). Shows the Companies / People / Members figures on Home, as in the approved mockup `docs/design/orbit-ui-mockup-v2.html` (Home, the 3-column strip under the title). Branch `feature/home-figures-strip`. Sidebar counts are **not** in scope: they wait for Hinan's Directory sidebar group (#31).

## Global Constraints

- Design: calm-density tokens only (`packages/ui/src/tokens.css`), no raw hex, no new colors. Banned: mono labels, uppercase tracked labels, middle-dot strings, arrows in text, icons in the strip, colored up/down deltas, cards inside cards.
- Server component; data comes from `getDirectoryFigures(ctx)` (`@orbit/module-directory/figures`) and `getMemberFigures(ctx)` (`@orbit/module-org/member-figures`), called in parallel with the existing Home reads. A `null` figure is not shown; if all three are `null`, the strip is not rendered.
- All text through i18n (`packages/core/src/i18n/en.ts`).
- Accessibility: the strip is a `<dl>`-style structure (label = term, number = definition) or an equivalent with correct semantics; numbers `tabular-nums`; light and dark pass axe.
- Test-first. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` (web) green; e2e runs in CI if port 3000 is busy locally.

## Task 1 — Figures strip on Home

Files owned: `apps/web/src/app/(app)/page.tsx`, `apps/web/src/lib/home.ts`, `apps/web/src/lib/home.test.ts`, `packages/core/src/i18n/en.ts` (new keys only), `apps/web/e2e/shell.spec.ts`, `apps/web/package.json` (add `@orbit/module-org` dependency only if missing).

1. `formatDelta(now: number, weekAgo: number): { key: MessageKey; n?: number }` in `home.ts` (pure):
   - `now - weekAgo > 0` → key `home.figures.up`, text "+{n} vs last week"
   - `< 0` → key `home.figures.down`, text "−{n} vs last week" (U+2212 minus, `n` = absolute value)
   - `= 0` → key `home.figures.same`, text "Same as last week"
   Unit tests for the three cases plus large numbers.
2. Labels: `home.figures.companies` "Companies", `home.figures.people` "People", `home.figures.members` "Members". Numbers formatted with `Intl.NumberFormat("en-GB")`.
3. Layout (matches the mockup): one bordered surface (`rounded-lg border border-border bg-surface-1`), placed between the title row and the checklist/activity grid. Columns: 3 equal at ≥ 640px, separated by a 1px left border; stacked below 640px with a top border instead. Each cell: padding 14px 16px; label `text-text-muted`; number 20px, `font-medium`, `tabular-nums`; delta 12px `text-text-muted tabular-nums`. Cells are not links.
4. Visible cells follow permissions (null figures dropped); the remaining cells share the width equally.
5. e2e (`shell.spec.ts`): after signup the owner sees the strip with Companies 0, People 0, Members 1 and "Same as last week" for companies; axe light and dark still pass.

Done when: strip renders on Home in both themes, tests green, reviewed.
