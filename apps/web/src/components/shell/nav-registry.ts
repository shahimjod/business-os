import {
  BookOpen,
  Building2,
  Handshake,
  Home,
  Landmark,
  LayoutDashboard,
  ListTodo,
  ListTree,
  Settings,
  type LucideIcon,
} from "lucide-react";
import type { MessageKey } from "@orbit/core/i18n";

export type SubNavItem = { label: MessageKey; href: string; permission?: string };
export type NavItem = {
  id: string;
  label: MessageKey;
  href: string;
  icon: LucideIcon;
  permission?: string;
  /** Active for every path under this prefix (default: exact `href`). */
  activePrefix?: string;
  /** Optional muted count shown right-aligned. */
  count?: number;
  /** Sub-pages shown nested under the item while the user is inside `activePrefix`. */
  children?: SubNavItem[];
};
export type NavGroup = { id: string; label?: MessageKey; items: NavItem[] };

export const settingsNav: SubNavItem[] = [
  { label: "settings.organization", href: "/settings/organization", permission: "org.settings.read" },
  { label: "settings.members", href: "/settings/members", permission: "org.member.read" },
  { label: "settings.teams", href: "/settings/teams", permission: "org.member.read" },
  { label: "settings.currencies", href: "/settings/currencies", permission: "org.settings.read" },
  { label: "settings.taxRates", href: "/settings/tax-rates", permission: "org.settings.read" },
  { label: "settings.pipelines", href: "/settings/pipelines", permission: "crm.pipeline.manage" },
  { label: "settings.customFields", href: "/settings/custom-fields", permission: "org.field.manage" },
];

/** Sidebar groups. Filtered by permission now; by plan entitlement from Phase 0B. */
export const navRegistry: NavGroup[] = [
  { id: "home", items: [{ id: "home", label: "nav.home", href: "/", icon: Home }] },
  {
    id: "directory",
    items: [{ id: "directory", label: "nav.directory", href: "/directory/companies", icon: Building2, permission: "directory.company.read", activePrefix: "/directory" }],
  },
  {
  id: "crm",
  label: "nav.crm",
  items: [
    {
      id: "crm-overview",
      label: "nav.crmOverview",
      href: "/crm",
      icon: LayoutDashboard,
      permission: "crm.deal.read",
    },
    {
      id: "deals",
      label: "nav.deals",
      href: "/crm/deals/board",
      icon: Handshake,
      permission: "crm.deal.read",
      activePrefix: "/crm/deals",
    },
    {
      id: "tasks",
      label: "nav.tasks",
      href: "/crm/tasks",
      icon: ListTodo,
      permission: "crm.task.read",
      activePrefix: "/crm/tasks",
    },
  ],
},
  {
    id: "finance",
    label: "nav.finance",
    items: [
      { id: "finance-books", label: "nav.financeBooks", href: "/finance", icon: Landmark, permission: "finance.books.view" },
      { id: "finance-accounts", label: "nav.financeAccounts", href: "/finance/accounts", icon: ListTree, permission: "finance.books.view" },
      { id: "finance-journal", label: "nav.financeJournal", href: "/finance/journal", icon: BookOpen, permission: "finance.books.view", activePrefix: "/finance/journal" },
    ],
  },
  {
    id: "organization",
    label: "nav.organization",
    items: [
      { id: "settings", label: "nav.settings", href: "/settings/organization", icon: Settings, permission: "org.settings.read", activePrefix: "/settings", children: settingsNav },
    ],
  },
];

/** Every page the sidebar links to, for the palette's "Go to" entries; an item with sub-pages is listed through them. */
export const navPages = () =>
  navRegistry.flatMap((g) =>
    g.items.flatMap((i) => (i.children ?? [i]).map((p) => ({ label: p.label, href: p.href, permission: p.permission, section: i.children ? i.label : g.label }))),
  );

/** Every permission the shell (nav + built-in commands) checks; the server resolves these against the grants. */
export const SHELL_PERMISSIONS = [
  ...new Set([
    ...navRegistry.flatMap((g) => g.items).flatMap((i) => [i, ...(i.children ?? [])]).flatMap((i) => (i.permission ? [i.permission] : [])),
    "org.member.invite",
    "org.team.manage",
    "crm.deal.create",
    "crm.task.create",
    "directory.company.create",
    "directory.person.create",
  ]),
];

/** The part of them the user holds. Finance records have no owner, so there only scope "all" counts, as in its service. */
export const shellPermissions = (scopeOf: (permission: string) => string | null) =>
  SHELL_PERMISSIONS.filter((p) => (p.startsWith("finance.") ? scopeOf(p) === "all" : scopeOf(p) !== null));

export const isAllowed = (permission: string | undefined, allowed: readonly string[]) => !permission || allowed.includes(permission);

/** The groups, items and sub-items the user may see; empty groups are dropped. */
export const visibleNav = (allowed: readonly string[]): NavGroup[] =>
  navRegistry
    .map((g) => ({
      ...g,
      items: g.items
        .filter((i) => isAllowed(i.permission, allowed))
        .map((i) => (i.children ? { ...i, children: i.children.filter((c) => isAllowed(c.permission, allowed)) } : i)),
    }))
    .filter((g) => g.items.length > 0);

/**
 * Which link of `item` is the current page: a sub-page's href (exact or nested path), "parent" when the user is
 * inside the item but on no listed sub-page, or null when outside it.
 */
export function currentLink(item: NavItem, pathname: string): string | "parent" | null {
  const inside = item.activePrefix ? pathname.startsWith(item.activePrefix) : pathname === item.href;
  if (!inside) return null;
  return item.children?.find((c) => pathname === c.href || pathname.startsWith(`${c.href}/`))?.href ?? "parent";
}
