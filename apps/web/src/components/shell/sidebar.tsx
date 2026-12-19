"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { cn, focusRing } from "@orbit/ui";
import { visibleNav, type NavItem } from "./nav-registry";

const row = "orbit-transition flex h-8 items-center gap-2.5 rounded-(--radius-sm) px-2.5 text-sm text-text-muted hover:bg-surface-2 hover:text-text";
const activeRow = "bg-surface-2 font-medium text-text shadow-[inset_0_0_0_1px_var(--border)]";

/** The one app sidebar: labeled groups from the nav registry; a section's sub-pages nest under it while inside it. */
export function Sidebar({ allowed, onNavigate, className }: { allowed: readonly string[]; onNavigate?: () => void; className?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={t("nav.main")} className={cn("w-58 shrink-0 overflow-y-auto border-r border-border bg-bg px-2.5 py-3", className)}>
      {visibleNav(allowed).map((g) => (
        <div key={g.id}>
          {g.label && (
            <div id={`nav-group-${g.id}`} className="px-2.5 pt-6 pb-2 text-xs text-text-muted">
              {t(g.label)}
            </div>
          )}
          <ul aria-labelledby={g.label ? `nav-group-${g.id}` : undefined} className="flex flex-col gap-0.5">
            {g.items.map((i) => (
              <Item key={i.id} item={i} pathname={pathname} onNavigate={onNavigate} />
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Item({ item: i, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate?: () => void }) {
  const inside = i.activePrefix ? pathname.startsWith(i.activePrefix) : pathname === i.href;
  const nested = inside && i.children?.length ? i.children : null;
  return (
    <li>
      <Link
        href={i.href}
        onClick={onNavigate}
        // With sub-pages shown, the current sub-page carries the active state, not its parent.
        aria-current={inside && !nested ? "page" : undefined}
        className={cn(row, inside && (nested ? "font-medium text-text" : activeRow), focusRing)}
      >
        <i.icon aria-hidden className="size-4 shrink-0" />
        <span className="truncate">{t(i.label)}</span>
        {i.count !== undefined && <span className="ml-auto text-xs text-text-muted tabular-nums">{i.count}</span>}
      </Link>
      {nested && (
        <ul className="mt-0.5 flex flex-col gap-0.5">
          {nested.map((c) => {
            const active = pathname === c.href || pathname.startsWith(`${c.href}/`);
            return (
              <li key={c.href}>
                <Link href={c.href} onClick={onNavigate} aria-current={active ? "page" : undefined} className={cn(row, "pl-9", active && activeRow, focusRing)}>
                  <span className="truncate">{t(c.label)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
