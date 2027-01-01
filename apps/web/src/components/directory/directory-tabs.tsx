import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { cn, focusRing } from "@orbit/ui";

const TABS = [
  { id: "companies", href: "/directory/companies", label: "directory.companies" },
  { id: "people", href: "/directory/people", label: "directory.people" },
] as const;

export function DirectoryTabs({ active }: { active: "companies" | "people" }) {
  return (
    <nav aria-label={t("directory.tabs")} className="flex gap-1 border-b border-border print:hidden">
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
