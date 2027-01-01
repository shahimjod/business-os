import type { ReactNode } from "react";
import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { focusRing } from "@orbit/ui";
import { PrintButton } from "./print";

export type RecordSection = {
  id: string;
  label: string;
  count?: number | null;
  content: ReactNode;
};

export function ModuleRecordPage(props: {
  breadcrumb: { label: string; href: string };
  title: string;
  avatar: ReactNode;
  badge?: ReactNode;
  /** Up to 3 values, spaced apart without separators. */
  summary: string[];
  /** One primary action plus secondaries. */
  actions: ReactNode;
  /** The first section is Overview. */
  sections: RecordSection[];
  /** Omitted: no activity column. */
  activity?: ReactNode;
}) {
  const { breadcrumb, title, avatar, badge, summary, actions, sections, activity } = props;
  // wrap-anywhere is inherited: a name with no place to wrap breaks instead of pushing the page sideways on a phone.
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 wrap-anywhere">
      <nav aria-label={t("module.breadcrumb")} className="text-sm text-text-muted print:hidden">
        <ol className="flex items-center gap-1.5">
          {/* shrink-0: the inherited wrap-anywhere would otherwise split the label for a long title. */}
          <li className="shrink-0">
            <Link href={breadcrumb.href} className={`orbit-transition rounded-(--radius-sm) hover:text-text ${focusRing}`}>
              {breadcrumb.label}
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li aria-current="page">{title}</li>
        </ol>
      </nav>

      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
          {avatar}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold">{title}</h1>
              {badge}
            </div>
            {summary.length > 0 && (
              <p className="mt-0.5 flex flex-wrap gap-x-4 text-sm text-text-muted">
                {summary.slice(0, 3).map((s, i) => (
                  <span key={i}>{s}</span>
                ))}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <PrintButton />
          {actions}
        </div>
      </header>

      <div className="grid items-start gap-4 print:block print:space-y-4 lg:grid-cols-[176px_minmax(0,1fr)] xl:grid-cols-[176px_minmax(0,1fr)_320px]">
        <nav aria-label={t("module.sections")} className="print:hidden">
          <ul className="flex flex-wrap gap-1 lg:flex-col">
            {sections.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className={`orbit-transition flex h-8 items-center gap-2 rounded-(--radius-sm) px-2.5 text-sm hover:bg-surface-2 ${focusRing}`}
                >
                  {s.label}
                  {s.count != null && (
                    <span className="ml-auto text-text-muted tabular-nums">{s.count}</span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-4">
          {sections.map((s) => (
            <section
              key={s.id}
              id={s.id}
              aria-label={s.label}
              className="scroll-mt-4 rounded-(--radius-md) border border-border bg-surface-1"
            >
              {s.content}
            </section>
          ))}
        </div>

        {activity !== undefined && (
          <section
            aria-labelledby="record-activity"
            className="rounded-(--radius-md) border border-border bg-surface-1 lg:col-start-2 xl:col-start-3 xl:row-start-1"
          >
            <h2 id="record-activity" className="flex h-11 items-center px-4 text-sm font-medium">
              {t("module.activity")}
            </h2>
            {activity}
          </section>
        )}
      </div>
    </div>
  );
}
