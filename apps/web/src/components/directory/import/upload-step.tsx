"use client";

import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { parseCsvFile, type ParseErrorCode, type ParseOutcome } from "@orbit/module-directory/csv";
import { Button, FormField, Input } from "@orbit/ui";

export function UploadStep({
  error,
  backHref,
  onParsed,
}: {
  error?: { code: ParseErrorCode; row?: number };
  backHref: string;
  onParsed: (outcome: ParseOutcome) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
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
            className="h-auto py-1.5"
            onChange={(event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              if (!file) return;
              void parseCsvFile(file)
                .catch((): ParseOutcome => ({ ok: false, code: "malformed" }))
                .then((outcome) => {
                  // Lets the same file be picked again after it has been fixed.
                  input.value = "";
                  onParsed(outcome);
                });
            }}
          />
        )}
      </FormField>
      <div>
        <Button asChild variant="secondary">
          <Link href={backHref}>{t("common.cancel")}</Link>
        </Button>
      </div>
    </div>
  );
}
