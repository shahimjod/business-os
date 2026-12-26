"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Button } from "@orbit/ui";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { archiveCompanyAction, restoreCompanyAction } from "./actions";

export function ArchiveButton({ id, archived }: { id: string; archived: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const setArchived = useOrgAction(archived ? restoreCompanyAction : archiveCompanyAction);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const res = await setArchived(id);
      if (!res.ok) return toast({ title: res.toast ?? t("errors.conflict"), tone: "danger" });
      toast({ title: archived ? t("directory.company.restoredToast") : t("directory.company.archivedToast") });
      router.refresh();
    });
  return (
    <Button variant="secondary" onClick={run} disabled={pending}>
      {archived ? t("directory.restore") : t("directory.archive")}
    </Button>
  );
}
