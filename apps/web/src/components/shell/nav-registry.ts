import {
  Building2,
  Handshake,
  Home,
  Landmark,
  Settings,
  type LucideIcon,
} from "lucide-react";
import type { MessageKey } from "@orbit/core/i18n";

/** A "+" beside a page: opens its form for a new record. */
export type NavCreate = { label: MessageKey; href: string; permission: string };
export type NavPage = { label: MessageKey; href: string; permission?: string; create?: NavCreate };
/** One row of the sidebar: a link (`href`) or a module that opens the list of its pages. */
export type NavModule = { id: string; label: MessageKey; icon: LucideIcon } & ({ href: string; pages?: undefined } | { href?: undefined; pages: NavPage[] });

export const settingsNav: NavPage[] = [
  { label: "settings.organization", href: "/settings/organization", permission: "org.settings.read" },
  { label: "settings.members", href: "/settings/members", permission: "org.member.read" },
  { label: "settings.teams", href: "/settings/teams", permission: "org.member.read" },
  { label: "settings.currencies", href: "/settings/currencies", permission: "org.settings.read" },
  { label: "settings.taxRates", href: "/settings/tax-rates", permission: "org.settings.read" },
  { label: "settings.pipelines", href: "/settings/pipelines", permission: "crm.pipeline.manage" },
  { label: "settings.customFields", href: "/settings/custom-fields", permission: "org.field.manage" },
];

/** Sidebar rows. Filtered by permission now; by plan entitlement later. */
export const navRegistry: NavModule[] = [
  { id: "home", label: "nav.home", icon: Home, href: "/" },
  {
    id: "directory",
    label: "nav.directory",
    icon: Building2,
    pages: [
      { label: "directory.companies", href: "/directory/companies", permission: "directory.company.read", create: { label: "directory.newCompany", href: "/directory/companies?new=1", permission: "directory.company.create" } },
      { label: "directory.people", href: "/directory/people", permission: "directory.person.read", create: { label: "directory.newPerson", href: "/directory/people?new=1", permission: "directory.person.create" } },
    ],
  },
  {
    id: "crm",
    label: "nav.crm",
    icon: Handshake,
    pages: [
      { label: "nav.crmOverview", href: "/crm", permission: "crm.deal.read" },
      { label: "nav.dealsBoard", href: "/crm/deals/board", permission: "crm.deal.read" },
      { label: "nav.dealsList", href: "/crm/deals", permission: "crm.deal.read", create: { label: "crm.deals.new", href: "/crm/deals?new=1", permission: "crm.deal.create" } },
      { label: "nav.tasks", href: "/crm/tasks", permission: "crm.task.read", create: { label: "crm.tasks.new", href: "/crm/tasks?new=1", permission: "crm.task.create" } },
      { label: "nav.taskCalendar", href: "/crm/tasks/calendar", permission: "crm.task.read" },
    ],
  },
  {
    id: "finance",
    label: "nav.finance",
    icon: Landmark,
    pages: [
      { label: "nav.financeBooks", href: "/finance", permission: "finance.books.view" },
      { label: "nav.financeAccounts", href: "/finance/accounts", permission: "finance.books.view" },
      { label: "nav.financeJournal", href: "/finance/journal", permission: "finance.books.view" },
    ],
  },
  { id: "settings", label: "nav.settings", icon: Settings, pages: settingsNav },
];

/** Every page the sidebar links to, for the palette's "Go to" entries. */
export const navPages = () =>
  navRegistry.flatMap((m) =>
    m.pages ? m.pages.map((p) => ({ label: p.label, href: p.href, permission: p.permission, section: m.label as MessageKey | undefined })) : [{ label: m.label, href: m.href, permission: undefined, section: undefined }],
  );

/** Every permission the shell (nav + built-in commands) checks; the server resolves these against the grants. */
export const SHELL_PERMISSIONS = [
  ...new Set([
    ...navRegistry.flatMap((m) => m.pages ?? []).flatMap((p) => [p.permission, p.create?.permission].filter((x) => x !== undefined)),
    "org.member.invite",
    "org.team.manage",
  ]),
];

/** The part of them the user holds. Finance records have no owner, so there only scope "all" counts, as in its service. */
export const shellPermissions = (scopeOf: (permission: string) => string | null) =>
  SHELL_PERMISSIONS.filter((p) => (p.startsWith("finance.") ? scopeOf(p) === "all" : scopeOf(p) !== null));

export const isAllowed = (permission: string | undefined, allowed: readonly string[]) => !permission || allowed.includes(permission);

/** The modules, pages and "+" links the user may see; a module without pages is dropped. */
export const visibleNav = (allowed: readonly string[]): NavModule[] =>
  navRegistry.flatMap((m): NavModule[] => {
    if (!m.pages) return [m];
    const pages = m.pages
      .filter((p) => isAllowed(p.permission, allowed))
      .map(({ create, ...p }) => (create && isAllowed(create.permission, allowed) ? { ...p, create } : p));
    return pages.length ? [{ ...m, pages }] : [];
  });

/** The sidebar link of the page shown: the longest one that is the path or a parent of it ("/crm/deals/<id>" is on "/crm/deals"). */
export function currentHref(pathname: string): string | null {
  const hits = navPages().filter((p) => pathname === p.href || (p.href !== "/" && pathname.startsWith(`${p.href}/`)));
  return hits.reduce<string | null>((best, p) => (best && best.length >= p.href.length ? best : p.href), null);
}
