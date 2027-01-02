"use client";

import { useRef, useState, type MouseEvent } from "react";
import { Download } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { IMPORT_LIMITS } from "@orbit/module-directory/csv";
import { Button } from "@orbit/ui";
import { useShownOrg } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { fetchExport } from "./export-download";

const count = new Intl.NumberFormat("en");

function save(blob: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** `list`: the export route with the list's query ("...?" when it has none). */
export function ExportButton({ list, label = t("directory.export") }: { list: string; label?: string }) {
  const toast = useToast();
  const org = useShownOrg();
  const href = `${list}&org=${org.tenantId}`;
  // Every request writes an audit entry: a second click must not start a second export.
  const busy = useRef(false);
  const [working, setWorking] = useState(false);

  async function download(event: MouseEvent) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    const out = await fetchExport(href);
    busy.current = false;
    setWorking(false);
    if (out.kind === "signedOut") {
      return window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    }
    if (out.kind === "orgSwitched") return org.refuse();
    if (out.kind === "limited") return toast({ title: t("directory.export.limitReached", { count: out.minutes, limit: IMPORT_LIMITS.exportsPerHour }), tone: "danger" });
    if (out.kind === "failed") return toast({ title: t("directory.export.failed"), tone: "danger" });
    save(out.blob, out.filename);
    if (out.truncated) toast({ title: t("directory.export.truncated", { limit: count.format(IMPORT_LIMITS.maxExportRows) }) });
  }

  // A plain anchor, not a Link: a prefetch would export. It still works before the page is interactive.
  return (
    <Button variant="secondary" asChild className="aria-busy:cursor-progress aria-busy:opacity-50">
      <a href={href} aria-busy={working || undefined} download onClick={(event) => void download(event)}>
        <Download aria-hidden="true" className="size-4" />
        {label}
      </a>
    </Button>
  );
}
