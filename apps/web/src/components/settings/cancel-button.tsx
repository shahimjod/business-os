import { Button, DialogClose } from "@orbit/ui";
import { t } from "@orbit/core/i18n";

/** Closes the dialog or sheet around it without saving. `disabled` while a save runs: it would be saved all the same. */
export const CancelButton = ({ disabled }: { disabled: boolean }) => (
  <DialogClose asChild>
    <Button type="button" variant="secondary" disabled={disabled}>{t("common.cancel")}</Button>
  </DialogClose>
);
