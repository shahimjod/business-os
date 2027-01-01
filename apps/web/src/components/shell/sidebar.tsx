"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Plus } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { cn, focusRing } from "@orbit/ui";
import { currentHref, visibleNav, type NavModule } from "./nav-registry";

const row = `orbit-transition flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-(--radius-sm) px-2.5 text-sm text-text-muted hover:bg-surface-2 hover:text-text lg:h-8 ${focusRing}`;
const activeRow = "bg-surface-2 font-medium text-text shadow-[inset_0_0_0_1px_var(--border)]";

/** The one app sidebar: a row per module that opens the list of its pages. One module is open at a time, first the one of the page shown. */
export function Sidebar({ allowed, onNavigate, className }: { allowed: readonly string[]; onNavigate?: () => void; className?: string }) {
  const current = currentHref(usePathname());
  const modules = visibleNav(allowed);
  const active = modules.find((m) => m.pages?.some((p) => p.href === current))?.id ?? null;
  const [open, setOpen] = useState(active);
  const [seen, setSeen] = useState(active);
  if (seen !== active) {
    setSeen(active);
    if (active) setOpen(active); // the page moved to another module, for example through the palette
  }
  return (
    <nav aria-label={t("nav.main")} className={cn("w-58 shrink-0 overflow-y-auto border-r border-border bg-bg px-2.5 py-3", className)}>
      <ul className="flex flex-col gap-0.5">
        {modules.map((m) => (
          <Module key={m.id} module={m} current={current} open={open === m.id} onToggle={() => setOpen(open === m.id ? null : m.id)} onNavigate={onNavigate} />
        ))}
      </ul>
    </nav>
  );
}

function Module(props: { module: NavModule; current: string | null; open: boolean; onToggle: () => void; onNavigate?: () => void }) {
  const { module: m, current, open, onNavigate } = props;
  const label = (
    <>
      <m.icon aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{t(m.label)}</span>
    </>
  );
  if (!m.pages) {
    const here = current === m.href;
    return (
      <li className="flex">
        <Link href={m.href} onClick={onNavigate} aria-current={here ? "page" : undefined} className={cn(row, here && activeRow)}>
          {label}
        </Link>
      </li>
    );
  }
  const id = `nav-${m.id}`;
  const inside = m.pages.some((p) => p.href === current);
  return (
    <li>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={props.onToggle} className={cn(row, "w-full", inside && "font-medium text-text")}>
        {label}
        <ChevronDown aria-hidden className={cn("ml-auto size-4 shrink-0 motion-safe:transition-transform", open && "rotate-180")} />
      </button>
      <ul id={id} hidden={!open} aria-label={t(m.label)} className={open ? "mt-0.5 flex flex-col gap-0.5 pb-1" : undefined}>
        {m.pages.map((p) => {
          const here = p.href === current;
          return (
            <li key={p.href} className="flex items-center gap-0.5">
              <Link href={p.href} onClick={onNavigate} aria-current={here ? "page" : undefined} className={cn(row, "pl-9", here && activeRow)}>
                <span className="truncate">{t(p.label)}</span>
              </Link>
              {p.create && (
                <Link
                  href={p.create.href}
                  onClick={onNavigate}
                  aria-label={t(p.create.label)}
                  title={t(p.create.label)}
                  className={`orbit-transition flex size-11 shrink-0 items-center justify-center rounded-(--radius-sm) text-text-muted hover:bg-surface-2 hover:text-text lg:size-8 ${focusRing}`}
                >
                  <Plus aria-hidden className="size-4" />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </li>
  );
}
