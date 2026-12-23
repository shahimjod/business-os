"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { cn, focusRing } from "@orbit/ui";
import { isAllowed, settingsNav } from "./nav-registry";

/** Contextual sidebar: the sections of the current module (only Settings has sections so far). */
export function Sidebar({ allowed, onNavigate, className }: { allowed: readonly string[]; onNavigate?: () => void; className?: string }) {
  const pathname = usePathname();
  if (!pathname.startsWith("/settings")) return null;
  return (
    <nav aria-label={t("nav.settings")} className={cn("w-56 shrink-0 border-r border-border bg-bg p-3", className)}>
      <h2 className="px-2 pb-2 text-xs font-medium text-text-muted">{t("nav.settings")}</h2>
      <ul className="flex flex-col gap-0.5">
        {settingsNav
          .filter((i) => isAllowed(i.permission, allowed))
          .map((i) => {
            const active = pathname === i.href;
            return (
              <li key={i.href}>
                <Link
                  href={i.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "orbit-transition flex h-8 items-center rounded-(--radius-sm) px-2 text-sm text-text-muted hover:bg-surface-2 hover:text-text",
                    active && "bg-surface-2 font-medium text-text",
                    focusRing,
                  )}
                >
                  {t(i.label)}
                </Link>
              </li>
            );
          })}
      </ul>
    </nav>
  );
}
