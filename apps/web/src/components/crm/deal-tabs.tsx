import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { cn, focusRing } from "@orbit/ui";

const TABS = [
  { id: "board", href: "/crm/deals/board", label: "crm.deals.board" },
  { id: "list", href: "/crm/deals", label: "crm.deals.list" },
] as const;

export function DealTabs({ active }: { active: "board" | "list" }) {
  return (
    <nav aria-label={t("crm.deals")} className="flex gap-1 border-b border-border">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          aria-current={tab.id === active ? "page" : undefined}
          className={cn(
            `orbit-transition -mb-px flex h-8 items-center border-b-2 border-transparent px-3 text-sm text-text-muted hover:text-text aria-[current=page]:border-accent aria-[current=page]:text-text ${focusRing}`,
          )}
        >
          {t(tab.label)}
        </Link>
      ))}
    </nav>
  );
}
