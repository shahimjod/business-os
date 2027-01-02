import { Button, DialogClose } from "@orbit/ui";
import { t } from "@orbit/core/i18n";

/** Closes the dialog or sheet around it without saving. */
export const CancelButton = () => (
  <DialogClose asChild>
    <Button type="button" variant="secondary">{t("common.cancel")}</Button>
  </DialogClose>
);
