"use client";

import { useId } from "react";
import Link from "next/link";
import { t } from "@orbit/core/i18n";
import {
  MAPPING_FIELDS,
  betterKind,
  mappingProblems,
  type ColumnMapping,
  type ImportField,
  type ImportKind,
  type ParsedCsv,
} from "@orbit/module-directory/csv";
import { Badge, Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@orbit/ui";

/** Radix Select does not allow an empty item value. */
const SKIP = "__skip";
const TONES = { mapped: "success", skipped: "neutral", conflict: "danger" } as const;

export const fieldLabel = (f: ImportField): string =>
  t(f === "companyDomain" || f === "companyName" || f === "fullName" ? `directory.import.field.${f}` : `directory.field.${f}`);

export function MapStep({
  kind,
  csv,
  mapping,
  onColumn,
  onBack,
  onNext,
}: {
  kind: ImportKind;
  csv: ParsedCsv;
  mapping: ColumnMapping;
  onColumn: (index: number, field: ImportField | null) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const problemsId = useId();
  const fields = MAPPING_FIELDS[kind];
  const { missing, duplicated, nameConflict } = mappingProblems(kind, mapping);
  const example = (index: number) => csv.rows.slice(0, 3).find((row) => row[index]?.trim())?.[index];
  const skipped = csv.headers.flatMap((header, index) => (mapping[index] ? [] : [{ header, index }]));
  const names = (list: ImportField[]) => list.map(fieldLabel).join(", ");
  const conflicts = new Set<ImportField>([...duplicated, ...(nameConflict ? (["fullName", "firstName", "lastName"] as const) : [])]);
  const status = (field: ImportField | null | undefined) => (!field ? "skipped" : conflicts.has(field) ? "conflict" : "mapped");
  const other = betterKind(kind, csv.headers);

  return (
    <div className="flex flex-col gap-4">
      {other && (
        <div role="status" className="flex flex-col items-start gap-2 rounded-(--radius-md) border border-border bg-surface-1 p-4 text-sm">
          <p>{t(`directory.import.wrongKind.${other}`)}</p>
          <Button asChild variant="secondary" size="sm">
            <Link href={`/directory/import/${other}`}>{t(`directory.import.openKind.${other}`)}</Link>
          </Button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table role="table" className="w-full text-left text-sm max-sm:block max-sm:[&_tbody]:block">
          <caption className="sr-only">{t("directory.import.map")}</caption>
          <thead role="rowgroup" className="text-xs text-text-muted max-sm:sr-only">
            <tr role="row">
              <th role="columnheader" scope="col" className="py-2 pr-4 font-medium">{t("directory.import.column")}</th>
              <th role="columnheader" scope="col" className="py-2 pr-4 font-medium">{t("directory.import.example")}</th>
              <th role="columnheader" scope="col" className="py-2 pr-4 font-medium">{t("directory.import.as")}</th>
              <th role="columnheader" scope="col" className="py-2 font-medium">{t("directory.import.status")}</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {csv.headers.map((header, index) => (
              <tr role="row" key={index} className="border-t border-border max-sm:block max-sm:py-2">
                <th role="rowheader" scope="row" title={header} className="max-w-[24ch] truncate py-1.5 pr-4 font-normal max-sm:block max-sm:max-w-full max-sm:py-0">{header}</th>
                <td role="cell" title={example(index)} className="max-w-[40ch] truncate py-1.5 pr-4 text-text-muted max-sm:block max-sm:max-w-[calc(100vw-3rem)] max-sm:py-1">
                  {example(index)}
                </td>
                <td role="cell" className="w-56 py-1.5 pr-4 max-sm:block max-sm:w-full max-sm:py-0">
                  {/* The column header is visually hidden when rows stack; the trigger's aria-label names it for readers. */}
                  <span aria-hidden="true" className="text-xs text-text-muted sm:hidden">{t("directory.import.as")}</span>
                  <Select
                    value={mapping[index] ?? SKIP}
                    onValueChange={(v) => onColumn(index, v === SKIP ? null : (v as ImportField))}
                  >
                    <SelectTrigger
                      aria-label={t("directory.import.importAs", { column: header })}
                      {...(status(mapping[index]) === "conflict" && { "aria-invalid": true, "aria-describedby": problemsId })}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SKIP}>{t("directory.import.skip")}</SelectItem>
                      {fields.map((f) => (
                        <SelectItem key={f} value={f}>{mapping.some((m, i) => m === f && i !== index) ? t("directory.import.usedElsewhere", { field: fieldLabel(f) }) : fieldLabel(f)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </td>
                <td role="cell" className="py-1.5 max-sm:block">
                  <Badge tone={TONES[status(mapping[index])]}>{t(`directory.import.status.${status(mapping[index])}`)}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <p role="status" className="tabular-nums">
          {t("directory.import.mappedCount", { mapped: csv.headers.length - skipped.length, skipped: skipped.length })}
        </p>
        {skipped.length > 0 && (
          <>
            <p>{t("directory.import.notImported")}</p>
            <ul className="list-disc pl-5 break-words text-text-muted">
              {skipped.map(({ header, index }) => (
                <li key={index}>
                  {example(index) ? t("directory.import.columnExample", { column: header, value: example(index)! }) : t("directory.import.columnNoExample", { column: header })}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div id={problemsId} role="alert" className="text-sm text-danger">
        {missing.length > 0 && <p>{t(kind === "people" ? "directory.import.missingName" : "directory.import.missing", { fields: names(missing) })}</p>}
        {nameConflict && <p>{t("directory.import.nameConflict")}</p>}
        {duplicated.length > 0 && <p>{t("directory.import.duplicated", { fields: names(duplicated) })}</p>}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={onBack}>{t("directory.import.back")}</Button>
        <Button type="button" disabled={missing.length + duplicated.length > 0 || nameConflict} onClick={onNext}>
          {t("directory.import.next")}
        </Button>
      </div>
    </div>
  );
}
