"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { cn, focusRing } from "@orbit/ui";
import { isAllowed, navRegistry } from "./nav-registry";

export function ModuleRail({ allowed, variant = "rail", onNavigate, className }: { allowed: readonly string[]; variant?: "rail" | "drawer"; onNavigate?: () => void; className?: string }) {
  const pathname = usePathname();
  const items = navRegistry.filter((i) => isAllowed(i.permission, allowed));
  return (
    <nav aria-label={t("shell.modules")} className={cn(variant === "rail" && "w-16 shrink-0 border-r border-border bg-surface-1 py-3", className)}>
      <ul className={cn("flex flex-col gap-1", variant === "rail" && "items-center")}>
        {items.map((i) => {
          const active = i.activePrefix ? pathname.startsWith(i.activePrefix) : pathname === i.href;
          return (
            <li key={i.id}>
              <Link
                href={i.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "orbit-transition flex items-center rounded-(--radius-sm) text-text-muted hover:bg-surface-2 hover:text-text",
                  variant === "rail" ? "w-14 flex-col gap-1 py-1.5 text-xs" : "h-9 gap-3 px-2 text-sm",
                  active && "bg-surface-2 font-medium text-text",
                  focusRing,
                )}
              >
                <i.icon aria-hidden className={variant === "rail" ? "size-5" : "size-4"} />
                {t(i.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
