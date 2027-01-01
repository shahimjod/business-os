"use client";

import Link from "next/link";
import { useRef, useSyncExternalStore } from "react";
import { t } from "@orbit/core/i18n";
import {
  COMPANY_FIELDS,
  PERSON_FIELDS,
  parseCsvFile,
  toCsv,
  type ImportKind,
  type ParseErrorCode,
  type ParseOutcome,
} from "@orbit/module-directory/csv";
import { Button, FormField, Input } from "@orbit/ui";
import { fieldLabel } from "./map-step";

/** Invented records, in the order of COMPANY_FIELDS and PERSON_FIELDS. */
const SAMPLE_ROWS: Record<ImportKind, string[][]> = {
  companies: [
    ["Example Traders", "traders.example.com", "https://traders.example.com", "(555) 010-0100", "Retail", "1 Market Road", "Floor 2", "Pune", "Maharashtra", "411001", "India"],
    ["Sample Foods", "foods.example.com", "https://foods.example.com", "(555) 010-0101", "Food", "2 King Street", "", "Riyadh", "", "11564", "Saudi Arabia"],
  ],
  people: [
    ["Ann", "Lee", "ann.lee@example.com", "(555) 010-0102", "Buyer", "Example Traders", "traders.example.com"],
    ["Omar", "Hassan", "omar.hassan@example.com", "(555) 010-0103", "Owner", "Sample Foods", "foods.example.com"],
  ],
};

export const sampleCsv = (kind: ImportKind): string =>
  toCsv((kind === "companies" ? COMPANY_FIELDS : PERSON_FIELDS).map(fieldLabel), SAMPLE_ROWS[kind]);

/** Calls `then` only if no later pick started while `pending` was running. */
export async function onlyLatest<T>(latest: { current: number }, pending: Promise<T>, then: (value: T) => void) {
  const pick = ++latest.current;
  const value = await pending;
  if (pick === latest.current) then(value);
}

const noSubscription = () => () => {};

export function UploadStep({
  kind,
  error,
  backHref,
  onParsed,
  requiredFields = [],
}: {
  kind: ImportKind;
  error?: { code: ParseErrorCode; row?: number };
  backHref: string;
  onParsed: (outcome: ParseOutcome) => void;
  /** Labels of required custom fields, which a CSV cannot fill. */
  requiredFields?: string[];
}) {
  const latest = useRef(0);
  // False in the server HTML and until hydration, when a picked file would have no handler.
  const ready = useSyncExternalStore(noSubscription, () => true, () => false);
  return (
    <div className="flex flex-col gap-4">
      {requiredFields.length > 0 && (
        <p role="alert" className="text-sm text-danger">
          {t("directory.import.blockedByFields", { fields: requiredFields.join(", ") })}
        </p>
      )}
      <FormField
        label={t("directory.import.file")}
        hint={t("directory.import.fileHint")}
        error={error && t(`directory.import.error.${error.code}`, { row: error.row ?? 1 })}
      >
        {(field) => (
          <Input
            {...field}
            type="file"
            accept=".csv,text/csv"
            disabled={!ready || requiredFields.length > 0}
            className="h-auto py-1.5"
            onChange={(event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              if (!file) return;
              const parsing = parseCsvFile(file).catch((): ParseOutcome => ({ ok: false, code: "malformed" }));
              void onlyLatest(latest, parsing, (outcome) => {
                // Lets the same file be picked again after it has been fixed.
                input.value = "";
                onParsed(outcome);
              });
            }}
          />
        )}
      </FormField>
      <div className="flex gap-2">
        <Button asChild variant="secondary">
          <Link href={backHref}>{t("common.cancel")}</Link>
        </Button>
        <Button asChild variant="secondary">
          <a download={`sample-${kind}.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${sampleCsv(kind)}`)}`}>
            {t("directory.import.sampleFile")}
          </a>
        </Button>
      </div>
    </div>
  );
}
