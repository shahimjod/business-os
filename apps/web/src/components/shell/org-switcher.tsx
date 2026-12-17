"use client";
import { useTransition } from "react";
import { ChevronsUpDown } from "lucide-react";
import { t } from "@orbit/core/i18n";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@orbit/ui";
import { switchOrgAction } from "@/app/(app)/actions";

export type OrgOption = { tenantId: string; name: string };

export function OrgSwitcher({ orgs, activeTenantId }: { orgs: OrgOption[]; activeTenantId: string }) {
  const [pending, start] = useTransition();
  const active = orgs.find((o) => o.tenantId === activeTenantId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" disabled={pending} aria-label={t("shell.orgSwitcher", { name: active?.name ?? "" })} className="max-w-60">
          <span className="truncate">{active?.name}</span>
          <ChevronsUpDown aria-hidden className="size-4 text-text-muted" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{t("shell.switchTo")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={activeTenantId}
          onValueChange={(id) => id !== activeTenantId && start(() => switchOrgAction(id))}
        >
          {orgs.map((o) => (
            <DropdownMenuRadioItem key={o.tenantId} value={o.tenantId}>
              {o.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
