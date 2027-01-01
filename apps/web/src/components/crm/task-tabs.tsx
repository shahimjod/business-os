import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { cn, focusRing } from "@orbit/ui";
import { TASK_DEFAULTS, toTaskSearchParams, type TaskView } from "./task-view";

const TABS = [
  { id: "list", href: "/crm/tasks", label: "crm.tasks.list" },
  { id: "calendar", href: "/crm/tasks/calendar", label: "crm.tasks.calendar" },
] as const;

/** The owner filter and the search stay when the tab changes; the other filters exist on the list only. */
export function TaskTabs({ active, view }: { active: "list" | "calendar"; view: Pick<TaskView, "owner" | "q"> }) {
  const query = toTaskSearchParams({ ...TASK_DEFAULTS, owner: view.owner, q: view.q });
  return (
    <nav aria-label={t("crm.tasks")} className="flex gap-1 border-b border-border">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={query ? `${tab.href}?${query}` : tab.href}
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
