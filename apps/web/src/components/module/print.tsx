"use client";
import { Printer } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Button } from "@orbit/ui";

/** Opens the browser's print dialog. What paper shows is in the print rules of globals.css and the `print:` classes. */
export function PrintButton() {
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      <Printer aria-hidden className="size-4" />
      {t("module.print")}
    </Button>
  );
}

/** On paper only, for a list with more rows than are loaded. Lists load page by page, so the full number is not known. */
export function PrintedRows({ count }: { count: number }) {
  return <span className="hidden print:inline">{t("module.printedRows", { count })}</span>;
}
