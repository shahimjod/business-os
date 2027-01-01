"use client";
import { useTransition } from "react";
import Link from "next/link";
import { ChevronsUpDown } from "lucide-react";
import { t } from "@orbit/core/i18n";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@orbit/ui";
import { settingsNav } from "./nav-registry";
import { switchOrg } from "./org-tabs";

export type OrgOption = { tenantId: string; name: string };

export function OrgSwitcher({ orgs, activeTenantId, allowed }: { orgs: OrgOption[]; activeTenantId: string; allowed: readonly string[] }) {
  const [pending, start] = useTransition();
  const active = orgs.find((o) => o.tenantId === activeTenantId);
  const pages = settingsNav.slice(0, 2).filter((p) => !p.permission || allowed.includes(p.permission)); // Organization, Members
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" disabled={pending} aria-label={t("shell.orgSwitcher", { name: active?.name ?? "" })} className="max-w-60 min-w-0 shrink">
          <span className="truncate">{active?.name}</span>
          <ChevronsUpDown aria-hidden className="size-4 text-text-muted" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-w-[calc(100vw-1.5rem)]">
        <DropdownMenuLabel>{t(orgs.length > 1 ? "shell.switchTo" : "shell.yourOrg")}</DropdownMenuLabel>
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
        {pages.length > 0 && <DropdownMenuSeparator />}
        {pages.map((p) => (
          <DropdownMenuItem key={p.href} asChild>
            <Link href={p.href}>{t(p.label)}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
