"use client";
import { Command as Cmdk } from "cmdk";
import { t } from "@orbit/core/i18n";
import { Dialog, DialogContent, DialogTitle } from "@orbit/ui";
import type { Command } from "./command-registry";

export function CommandPalette({ open, onOpenChange, commands }: { open: boolean; onOpenChange: (open: boolean) => void; commands: Command[] }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("common.close")} aria-describedby={undefined} className="top-[20%] max-w-lg translate-y-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">{t("palette.title")}</DialogTitle>
        {/* `label` names the input (cmdk wires it via aria-labelledby). */}
        <Cmdk label={t("palette.label")} loop className="[&_[cmdk-label]]:sr-only">
          <Cmdk.Input
            placeholder={t("palette.placeholder")}
            className="h-11 w-full border-b border-border bg-transparent px-4 pr-10 text-sm text-text outline-hidden placeholder:text-text-muted"
          />
          <Cmdk.List className="max-h-80 overflow-y-auto p-1">
            <Cmdk.Empty className="px-3 py-6 text-center text-sm text-text-muted">{t("palette.empty")}</Cmdk.Empty>
            {commands.map((c) => (
              <Cmdk.Item
                key={c.id}
                value={c.id}
                keywords={[c.label, ...(c.keywords ?? [])]}
                onSelect={() => {
                  onOpenChange(false);
                  c.perform();
                }}
                className="flex h-9 cursor-default items-center rounded-(--radius-sm) px-3 text-sm data-[selected=true]:bg-surface-2 data-[selected=true]:shadow-[inset_3px_0_0_var(--focus-ring)]"
              >
                {c.label}
              </Cmdk.Item>
            ))}
          </Cmdk.List>
        </Cmdk>
      </DialogContent>
    </Dialog>
  );
}
