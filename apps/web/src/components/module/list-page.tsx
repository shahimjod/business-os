import type { ReactNode } from "react";
import { t } from "@orbit/core/i18n";
import {
  Badge,
  Button,
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@orbit/ui";
import { PrintButton } from "./print";
import { SELECT_MAX } from "./use-selection";

export function ModuleListPage(props: {
  title: string;
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
  viewsMenu?: ReactNode;
  search: ReactNode;
  columnsMenu?: ReactNode;
  /** Panel body; the panel is hidden when undefined. */
  filters?: ReactNode;
  /** Badge on the small-screen Filters button. */
  activeFilterCount: number;
  /** count > 0 swaps the view row for the selection bar. */
  selection?: { count: number; actions: ReactNode; onClear(): void };
  children: ReactNode;
}) {
  const { selection, filters } = props;
  const selecting = !!selection && selection.count > 0;
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">{props.title}</h1>
        {/* Some actions are links (Import), which the rule for buttons on paper does not reach. */}
        <div className="contents print:hidden">
          <PrintButton />
          {props.secondaryActions}
          {props.primaryAction}
        </div>
      </header>

      <span aria-live="polite" className="sr-only">
        {selecting ? t("module.selected", { count: selection.count }) : ""}
      </span>

      {/* -top-6 undoes the scroller's p-6, so the selection bar sticks to its very top. */}
      <div className={`flex flex-wrap items-center gap-2 print:hidden${selecting ? " sticky -top-6 z-10 -my-2 bg-bg py-2" : ""}`}>
        {selecting ? (
          <div
            role="region"
            aria-label={t("module.selected", { count: selection.count })}
            className="flex min-h-8 flex-wrap items-center gap-3"
          >
            <span className="text-sm font-medium tabular-nums">
              {t("module.selected", { count: selection.count })}
            </span>
            {selection.actions}
            <Button variant="ghost" onClick={selection.onClear}>
              {t("module.clearSelection")}
            </Button>
            {selection.count >= SELECT_MAX && (
              <span className="text-sm text-text-muted">{t("module.selectLimit")}</span>
            )}
          </div>
        ) : (
          <>
            {props.viewsMenu}
            {props.search}
            {props.columnsMenu && <div className="ml-auto">{props.columnsMenu}</div>}
          </>
        )}
        {filters !== undefined && (
          <div className="lg:hidden">
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary">
                  {t("module.filters")}
                  {props.activeFilterCount > 0 && (
                    <Badge tone="accent" className="tabular-nums">
                      {props.activeFilterCount}
                    </Badge>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent side="left">
                <SheetTitle>{t("module.filters")}</SheetTitle>
                {filters}
              </SheetContent>
            </Sheet>
          </div>
        )}
      </div>

      <div className="flex items-start gap-4">
        {filters !== undefined && (
          <aside aria-label={t("module.filters")} className="hidden w-60 shrink-0 lg:block print:hidden">
            {filters}
          </aside>
        )}
        {/* Own scroll area, so that a wide table shows its scroll bar in the window. The scroll margin keeps a focused row out from under the heading or the bar. */}
        <div className={`@container min-w-0 flex-1 overflow-x-auto lg:max-h-[max(20rem,calc(100dvh-15rem))] lg:overflow-auto lg:[&_tbody_*]:scroll-mt-16 lg:[&_thead]:sticky lg:[&_thead]:top-0 lg:[&_thead]:z-[1] lg:[&_thead]:shadow-[0_-2px_0_var(--surface-2),0_1px_0_var(--border)] print:max-h-none! print:overflow-visible!${selecting ? " max-lg:[&_tbody_*]:scroll-mt-32" : ""}`}>{props.children}</div>
      </div>
    </div>
  );
}
