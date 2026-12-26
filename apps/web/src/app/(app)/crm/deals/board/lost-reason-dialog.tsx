"use client";
import { useState, type FormEvent } from "react";
import { t } from "@orbit/core/i18n";
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, FormField, Input } from "@orbit/ui";

/** Asks for an optional lost reason. Confirm passes the trimmed reason ("" when a shown one was erased, else undefined when blank); Cancel, close or Escape aborts. */
export function LostReasonDialog(props: { open: boolean; saved?: string; onCancel(): void; onConfirm(reason: string | undefined): void }) {
  const [reason, setReason] = useState("");
  // A deal that is already lost opens with its saved reason.
  const [wasOpen, setWasOpen] = useState(props.open);
  if (wasOpen !== props.open) {
    setWasOpen(props.open);
    if (props.open) setReason(props.saved ?? "");
  }

  const cancel = () => {
    setReason("");
    props.onCancel();
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    const r = reason.trim();
    setReason("");
    // Erasing a shown reason clears it; blank with nothing shown says nothing.
    props.onConfirm(r || (props.saved ? "" : undefined));
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => !open && cancel()}
    >
      <DialogContent closeLabel={t("common.cancel")}>
        <DialogHeader>
          <DialogTitle>{t("crm.deal.lostReasonPrompt")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <FormField label={t("crm.deal.field.lostReason")}>
            {(p) => <Input {...p} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </FormField>
          <DialogFooter>
            <Button variant="secondary" type="button" onClick={cancel}>
              {t("common.close")}
            </Button>
            <Button type="submit">{t("crm.deal.markLost")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
