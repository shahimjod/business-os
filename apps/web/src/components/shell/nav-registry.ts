import { Home, Settings, type LucideIcon } from "lucide-react";
import type { MessageKey } from "@orbit/core/i18n";

export type NavItem = { id: string; label: MessageKey; href: string; icon: LucideIcon; permission?: string; activePrefix?: string };
export type SubNavItem = { label: MessageKey; href: string; permission?: string };

/** Module rail slots. Filtered by permission now; by plan entitlement from Phase 0B. */
export const navRegistry: NavItem[] = [
  { id: "home", label: "nav.home", href: "/", icon: Home },
  { id: "settings", label: "nav.settings", href: "/settings/organization", icon: Settings, permission: "org.settings.read", activePrefix: "/settings" },
];

export const settingsNav: SubNavItem[] = [
  { label: "settings.organization", href: "/settings/organization", permission: "org.settings.read" },
  { label: "settings.members", href: "/settings/members", permission: "org.member.read" },
  { label: "settings.teams", href: "/settings/teams", permission: "org.member.read" },
  { label: "settings.taxRates", href: "/settings/tax-rates", permission: "org.settings.read" },
  { label: "settings.currencies", href: "/settings/currencies", permission: "org.settings.read" },
];

/** Every permission the shell (nav + built-in commands) checks; the server resolves these against the grants. */
export const SHELL_PERMISSIONS = [
  ...new Set([
    ...[...navRegistry, ...settingsNav].flatMap((i) => (i.permission ? [i.permission] : [])),
    "org.member.invite",
    "org.team.manage",
  ]),
];

export const isAllowed = (permission: string | undefined, allowed: readonly string[]) => !permission || allowed.includes(permission);
