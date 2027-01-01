"use client";

import { t } from "@orbit/core/i18n";
import type { ColumnMapping, ImportField, ImportRow, RowIssue, RowWarning } from "@orbit/module-directory/csv";
import { Button, focusRing } from "@orbit/ui";
import { rowList, type ImportCheck } from "./import-state";
import { fieldLabel } from "./map-step";

/** The validated value of one mapped field; company address fields are nested on the row. */
function cell(row: ImportRow, field: ImportField): string {
  const values = { ...row, ...("address" in row ? row.address : undefined) } as Record<string, unknown>;
  const key = field === "addressLine1" ? "line1" : field === "addressLine2" ? "line2" : field;
  return String(values[key] ?? "");
}

const SHOWN_ISSUES = 50;

function IssueTable({ title, hint, issues }: { title: string; hint?: string; issues: (RowIssue | RowWarning)[] }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="text-left text-sm font-medium">{title}</caption>
          <thead className="text-xs text-text-muted">
            <tr>
              <th scope="col" className="py-2 pr-4 font-medium">{t("directory.import.issue.row")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("directory.import.issue.field")}</th>
              {hint && <th scope="col" className="py-2 pr-4 font-medium">{t("directory.import.issue.value")}</th>}
              <th scope="col" className="py-2 font-medium">{t("directory.import.issue.problem")}</th>
            </tr>
          </thead>
          <tbody>
            {issues.slice(0, SHOWN_ISSUES).map((issue) => (
              <tr key={`${issue.row}-${issue.field}`} className="border-t border-border">
                <td className="py-1.5 pr-4 tabular-nums">{issue.row}</td>
                <td className="py-1.5 pr-4">{fieldLabel(issue.field)}</td>
                {"value" in issue && <td className="max-w-[40ch] truncate py-1.5 pr-4">{issue.value}</td>}
                <td className="py-1.5">
                  {t(`directory.import.issue.${issue.code}`, { max: issue.max ?? 0 })}
                  {"value" in issue && ` (${t("directory.import.leftOut")})`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {issues.length > SHOWN_ISSUES && (
        <p className="text-sm text-text-muted">{t("directory.import.moreIssues", { count: issues.length - SHOWN_ISSUES })}</p>
      )}
      {hint && <p className="text-sm text-text-muted">{hint}</p>}
    </div>
  );
}

export function PreviewStep({
  mapping,
  valid,
  issues,
  warnings,
  inFileDuplicateRows,
  check,
  windows1252,
  onBack,
  onStart,
}: {
  mapping: ColumnMapping;
  valid: ImportRow[];
  issues: RowIssue[];
  warnings: RowWarning[];
  inFileDuplicateRows: number[];
  check?: ImportCheck;
  windows1252?: boolean | undefined;
  onBack: () => void;
  onStart: () => void;
}) {
  const fields = mapping.flatMap((f): ImportField[] => (f === "fullName" ? ["firstName", "lastName"] : f ? [f] : []));
  // A wrong decoding only shows in letters outside ASCII, so those rows lead the sample.
  const special = windows1252 ? valid.filter((row) => fields.some((f) => /[^\x00-\x7f]/.test(cell(row, f)))) : [];
  const sample = [...new Set([...special, ...valid])].slice(0, 10);
  const found = check && "existing" in check ? check : undefined;
  const blocked = check && "failure" in check && check.blocked;
  const ready = blocked ? 0 : valid.length - (found?.existing ?? 0);
  const figures = [
    ["directory.import.ready", ready],
    ["directory.import.withLeftOut", new Set(warnings.map((w) => w.row)).size],
    ["directory.import.withErrors", new Set(issues.map((i) => i.row)).size],
    ["directory.import.inFileDuplicates", inFileDuplicateRows.length],
    ...(found ? ([["directory.import.existing", found.existing]] as const) : []),
    ...(found && found.linked + found.unlinked > 0
      ? ([["directory.import.willLink", found.linked], ["directory.import.willNotLink", found.unlinked]] as const)
      : []),
  ] as const;

  const sampleTitle = special.length > 0 ? "directory.import.sampleSpecial" : "directory.import.sample";

  return (
    <div className="flex flex-col gap-4">
      {special.length > 0 && <p className="text-sm">{t("directory.import.windows1252")}</p>}
      <dl className="flex flex-wrap gap-6">
        {figures.map(([label, count]) => (
          <div key={label} className="flex flex-col">
            <dt className="text-xs text-text-muted">{t(label)}</dt>
            <dd className="text-xl font-semibold tabular-nums">{count}</dd>
          </div>
        ))}
      </dl>
      <div role="status" className="text-sm">
        {!check && valid.length > 0 && <p className="text-text-muted">{t("directory.import.checking")}</p>}
        {check && "failure" in check && <p className="text-danger">{!check.blocked && `${t("directory.import.checkFailed")} `}{check.failure}</p>}
        {found && found.nameExists > 0 && <p>{t("directory.import.nameExists", { count: found.nameExists })}</p>}
        {found && found.repeatedNames.length > 0 && (
          <p>{t("directory.import.repeatedNames", { count: found.repeatedNames.length, rows: rowList(found.repeatedNames) })}</p>
        )}
        {found && found.unlinked > 0 && <p>{t("directory.import.unlinkedHint")}</p>}
      </div>
      {issues.length > 0 && <IssueTable title={t("directory.import.issues")} issues={issues} />}
      {warnings.length > 0 && <IssueTable title={t("directory.import.leftOutTitle")} hint={t("directory.import.leftOutHint")} issues={warnings} />}
      {valid.length > 0 && (
        <div role="region" aria-label={t(sampleTitle)} tabIndex={0} className={`overflow-x-auto ${focusRing}`}>
          <table className="w-full text-left text-sm">
            <caption className="text-left text-sm font-medium">{t(sampleTitle)}</caption>
            <thead className="text-xs text-text-muted">
              <tr>
                {fields.map((f) => (
                  <th key={f} scope="col" className="py-2 pr-4 font-medium">{fieldLabel(f)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sample.map((row) => (
                <tr key={row.row} className="border-t border-border">
                  {fields.map((f) => (
                    <td key={f} className="max-w-[40ch] truncate py-1.5 pr-4">{cell(row, f)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={onBack}>{t("directory.import.back")}</Button>
        <Button type="button" disabled={ready === 0 || !check} onClick={onStart}>
          {t("directory.import.start", { count: ready })}
        </Button>
      </div>
    </div>
  );
}
