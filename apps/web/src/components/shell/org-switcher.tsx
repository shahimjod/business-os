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
import { switchOrg } from "./org-tabs";

export type OrgOption = { tenantId: string; name: string };

export function OrgSwitcher({ orgs, activeTenantId }: { orgs: OrgOption[]; activeTenantId: string }) {
  const [pending, start] = useTransition();
  const active = orgs.find((o) => o.tenantId === activeTenantId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" disabled={pending} aria-label={t("shell.orgSwitcher", { name: active?.name ?? "" })} className="max-w-60 min-w-0 shrink">
          <span className="truncate">{active?.name}</span>
          <ChevronsUpDown aria-hidden className="size-4 text-text-muted" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-w-[calc(100vw-1.5rem)]">
        <DropdownMenuLabel>{t("shell.switchTo")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={activeTenantId}
          onValueChange={(id) => id !== activeTenantId && start(() => switchOrg(id))}
        >
          {orgs.map((o) => (
            <DropdownMenuRadioItem key={o.tenantId} value={o.tenantId}>
              <span className="truncate">{o.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
