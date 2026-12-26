"use client";

import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { Button } from "@orbit/ui";
import { rowList, type Totals } from "./import-state";

export function ImportProgress({ done, total }: { done: number; total: number }) {
  return (
    <div className="flex flex-col gap-2">
      <p role="status" aria-live="polite" className="text-sm tabular-nums">
        {t("directory.import.progress", { done, total })}
      </p>
      <div
        role="progressbar"
        aria-label={t("directory.import.progressLabel")}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="h-1 overflow-hidden rounded-full bg-surface-2"
      >
        <div className="orbit-transition h-full bg-accent" style={{ width: `${(done / total) * 100}%` }} />
      </div>
    </div>
  );
}

/** What a stopped import saved, in rows of the user's file, so that no row is imported twice. */
function savedRows(lastRow: number | null | undefined, lost: boolean | undefined): string {
  if (lost) return lastRow ? t("directory.import.savedUpToUnsure", { row: lastRow }) : t("directory.import.failedPartial");
  if (lastRow === null) return t("directory.import.savedNone");
  return lastRow ? t("directory.import.savedUpTo", { row: lastRow, next: lastRow + 1 }) : t("directory.import.failedPartial");
}

export function ResultStep({
  totals,
  failure,
  lastRow,
  lost,
  backHref,
}: {
  totals: Totals;
  failure?: string;
  lastRow?: number | null;
  lost?: boolean;
  backHref: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      {failure !== undefined && (
        <div role="alert" className="text-sm text-danger">
          <p>{savedRows(lastRow, lost)}</p>
          <p>{failure}</p>
        </div>
      )}
      <ul className="flex flex-col gap-1 text-sm tabular-nums">
        <li>{t("directory.import.created", { count: totals.created })}</li>
        {totals.duplicates > 0 && <li>{t("directory.import.duplicates", { count: totals.duplicates })}</li>}
        {totals.unlinked > 0 && <li>{t("directory.import.unlinked", { count: totals.unlinked })}</li>}
      </ul>
      {totals.errorRows.length + totals.inFileDuplicates > 0 && (
        <dl className="grid w-fit grid-cols-[auto_auto] gap-x-4 gap-y-1 text-sm">
          <dt className="text-text-muted">{t("directory.import.withErrors")}</dt>
          <dd className="tabular-nums">{totals.errorRows.length}</dd>
          <dt className="text-text-muted">{t("directory.import.inFileDuplicates")}</dt>
          <dd className="tabular-nums">{totals.inFileDuplicates}</dd>
        </dl>
      )}
      {totals.errorRows.length > 0 && (
        <p className="text-sm tabular-nums">
          {/* After a stop with saved rows the user deletes rows by hand, so every row to keep is named. */}
          {t("directory.import.errorRows", {
            count: totals.errorRows.length,
            rows: lastRow ? totals.errorRows.join(", ") : rowList(totals.errorRows),
          })}
        </p>
      )}
      <div>
        <Button asChild>
          <Link href={backHref}>{t("directory.import.backToList")}</Link>
        </Button>
      </div>
    </div>
  );
}
