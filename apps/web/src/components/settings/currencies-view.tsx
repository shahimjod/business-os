"use client";
import { useState } from "react";
import { t } from "@orbit/core/i18n";
import { Badge, cn, EmptyState, focusRing, Input } from "@orbit/ui";
import { setCurrencyEnabledAction } from "@/app/(app)/settings/currencies/actions";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { PageHeader } from "./page-states";

type Currency = { code: string; name: string; enabled: boolean };

export function CurrenciesView({ currencies, baseCurrency, canManage }: { currencies: Currency[]; baseCurrency: string; canManage: boolean }) {
  const toast = useToast();
  const setCurrencyEnabled = useOrgAction(setCurrencyEnabledAction);
  const [query, setQuery] = useState("");
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const q = query.trim().toLowerCase();
  const shown = currencies.filter((c) => !q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));

  async function toggle(c: Currency, enabled: boolean) {
    setOverrides((o) => ({ ...o, [c.code]: enabled }));
    const res = await setCurrencyEnabled(c.code, enabled);
    if (!res.ok) {
      setOverrides((o) => ({ ...o, [c.code]: !enabled }));
      toast({ title: res.toast ?? t("errors.conflict"), tone: "danger" });
      return;
    }
    toast({ title: t(enabled ? "currencies.enabled" : "currencies.disabled", { code: c.code }) });
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader title={t("currencies.title")} subtitle={t("currencies.subtitle")} />
      <Input type="search" aria-label={t("currencies.search")} placeholder={t("currencies.search")} value={query} onChange={(e) => setQuery(e.target.value)} className="max-w-sm" />
      {shown.length === 0 ? (
        <EmptyState title={t("currencies.empty")} />
      ) : (
        <ul className="divide-y divide-border rounded-(--radius-md) border border-border bg-surface-1">
          {shown.map((c) => {
            const isBase = c.code === baseCurrency;
            const on = isBase || (overrides[c.code] ?? c.enabled);
            const descId = `cur-${c.code}`;
            return (
              <li key={c.code} className="flex items-center justify-between gap-4 px-4 py-2 text-sm">
                <span id={descId} className="flex items-center gap-2">
                  <span className="font-mono tabular">{c.code}</span>
                  <span className="text-text-muted">{c.name}</span>
                  {isBase && <Badge>{t("currencies.base")}</Badge>}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={c.code}
                  aria-describedby={descId}
                  disabled={isBase || !canManage}
                  onClick={() => void toggle(c, !on)}
                  className={cn(
                    "orbit-transition relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-border-strong disabled:opacity-50",
                    on ? "bg-accent" : "bg-surface-2",
                    focusRing,
                  )}
                >
                  <span aria-hidden className={cn("orbit-transition inline-block size-4 rounded-full bg-bg shadow", on ? "translate-x-4" : "translate-x-0.5")} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
