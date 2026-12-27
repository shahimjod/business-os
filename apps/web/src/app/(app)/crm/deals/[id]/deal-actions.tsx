"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, FormField, Input } from "@orbit/ui";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import type { ActionResult } from "@/lib/action-result";
import { archiveDealAction, markLostAction, markWonAction, restoreDealAction } from "./actions";

export function DealActions(props: {
  id: string;
  stageId: string;
  status: "open" | "won" | "lost";
  archived: boolean;
  canChange: boolean;
  canArchive: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const markWon = useOrgAction(markWonAction);
  const markLost = useOrgAction(markLostAction);
  const setArchived = useOrgAction(props.archived ? restoreDealAction : archiveDealAction);
  const [losing, setLosing] = useState(false);
  const [reason, setReason] = useState("");

  // Any failure (stale stage, archived) shows its toast, then re-reads the record.
  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast({ title: r.toast ?? t("errors.conflict"), tone: "danger" });
      else after?.();
      if (r.ok || !r.orgSwitched) router.refresh();
    });

  return (
    <>
      {props.canChange && !props.archived && props.status !== "won" && (
        <Button disabled={pending} onClick={() => run(() => markWon(props.id, props.stageId))}>
          {t("crm.deal.markWon")}
        </Button>
      )}
      {props.canChange && !props.archived && props.status !== "lost" && (
        <Button variant="secondary" disabled={pending} onClick={() => setLosing(true)}>
          {t("crm.deal.markLost")}
        </Button>
      )}
      {props.canArchive && (
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => run(() => setArchived(props.id))}
        >
          {props.archived ? t("crm.deal.restore") : t("crm.deal.archive")}
        </Button>
      )}
      <Dialog open={losing} onOpenChange={setLosing}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("crm.deal.markLost")}</DialogTitle>
          </DialogHeader>
          <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              setLosing(false);
              run(() => markLost(props.id, props.stageId, reason), () => setReason(""));
            }}
          >
            <FormField label={t("crm.deal.lostReasonPrompt")}>{(p) => <Input {...p} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setLosing(false)}>
                {t("crm.deal.cancel")}
              </Button>
              <Button type="submit" disabled={pending}>
                {t("crm.deal.markLost")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
