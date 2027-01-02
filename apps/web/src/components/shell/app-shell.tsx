"use client";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, Search, UserRound } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { applyTheme, Button, focusRing, Sheet, SheetContent, SheetTitle, THEME_STORAGE_KEY } from "@orbit/ui";
import { authClient } from "@/lib/auth-client";
import type { Me } from "@/lib/account";
import { AccountMenu } from "./account-menu";
import { CommandPalette } from "./command-palette";
import { registerCommand, useCommands, visibleCommands, type Command } from "./command-registry";
import { CreateMenu } from "./create-menu";
import { navPages } from "./nav-registry";
import { OrgSwitcher, type OrgOption } from "./org-switcher";
import { StaleOrgDialog, switchOrg, useStaleOrg } from "./org-tabs";
import { ShownOrgProvider } from "./shown-org";
import { Sidebar } from "./sidebar";

export type AppShellProps = {
  orgs: OrgOption[];
  activeTenantId: string;
  me: Me;
  /** Shell permissions the user holds (resolved server-side). */
  allowed: string[];
  /** Optional right panel (record detail / assistant). */
  panel?: ReactNode;
  children: ReactNode;
};

const noSubscribe = () => () => {};
const isApple = () => /Mac|iPhone|iPad/.test(navigator.platform);

export function AppShell({ orgs, activeTenantId, me, allowed, panel, children }: AppShellProps) {
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [themeKey, setThemeKey] = useState(0);
  const { stale, outdated, org } = useStaleOrg(activeTenantId);
  const commands = visibleCommands(useCommands(), allowed);
  // Server render and hydration use the Ctrl hint; Apple platforms switch to ⌘ right after, without a mismatch.
  const apple = useSyncExternalStore(noSubscribe, isApple, () => false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o && !stale);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stale]);

  useEffect(() => {
    const builtins: Command[] = [
      ...navPages().map((p) => ({
        id: `go:${p.href}`,
        label: t("palette.go", { name: t(p.label) }),
        keywords: p.section ? [t(p.section)] : [],
        permission: p.permission,
        perform: () => router.push(p.href),
      })),
      { id: "company.create", label: t("directory.newCompany"), permission: "directory.company.create", perform: () => router.push("/directory/companies?new=1") },
      { id: "person.create", label: t("directory.newPerson"), permission: "directory.person.create", perform: () => router.push("/directory/people?new=1") },
      { id: "deal.create", label: t("crm.deals.new"), permission: "crm.deal.create", perform: () => router.push("/crm/deals?new=1") },
      { id: "task.create", label: t("crm.tasks.new"), permission: "crm.task.create", perform: () => router.push("/crm/tasks?new=1") },
      { id: "member.invite", label: t("palette.inviteMember"), permission: "org.member.invite", perform: () => router.push("/settings/members?invite=1") },
      { id: "team.create", label: t("palette.createTeam"), permission: "org.team.manage", perform: () => router.push("/settings/teams?create=1") },
      ...orgs
        .filter((o) => o.tenantId !== activeTenantId)
        .map((o) => ({ id: `org:${o.tenantId}`, label: t("palette.switchOrg", { name: o.name }), perform: () => void switchOrg(o.tenantId) })),
      {
        id: "theme.toggle",
        label: t("palette.toggleTheme"),
        perform: () => {
          const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
          localStorage.setItem(THEME_STORAGE_KEY, next);
          applyTheme(next);
          setThemeKey((k) => k + 1); // remount the account menu so it reads the new preference
        },
      },
    ];
    const offs = builtins.map(registerCommand);
    return () => offs.forEach((off) => off());
  }, [router, orgs, activeTenantId]);

  async function signOut() {
    await authClient.signOut();
    router.replace("/login");
    router.refresh(); // drop cached signed-in segments
  }

  return (
    <div className="flex h-dvh bg-bg text-text print:block print:h-auto">
      <a href="#main" className="sr-only rounded-(--radius-sm) bg-surface-1 px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50">
        {t("shell.skip")}
      </a>
      <Sidebar allowed={allowed} className="hidden lg:block print:hidden" />
      <div className="flex min-w-0 flex-1 flex-col print:block">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-surface-1 px-3 print:hidden">
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <Button variant="ghost" size="icon" aria-label={t("shell.openNav")} className="lg:hidden" onClick={() => setDrawerOpen(true)}>
              <Menu aria-hidden className="size-4" />
            </Button>
            <SheetContent side="left" closeLabel={t("common.close")} aria-describedby={undefined} className="max-w-72 gap-0 p-4">
              <SheetTitle>{t("shell.navTitle")}</SheetTitle>
              {/* My account stays at the bottom of this drawer on every page, so the menu's own entry is hidden here. */}
              <Sidebar allowed={allowed} onNavigate={() => setDrawerOpen(false)} className="min-h-0 w-auto flex-1 border-0 bg-transparent px-0 [&_li:has(>a[href='/settings/account'])]:hidden" />
              <Link href="/settings/account" onClick={() => setDrawerOpen(false)} className={`orbit-transition mt-2 flex items-center gap-2.5 rounded-(--radius-sm) border-t border-border px-2.5 py-3 text-sm hover:bg-surface-2 ${focusRing}`}>
                <UserRound aria-hidden className="size-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block font-medium">{t("account.title")}</span>
                  <span className="block truncate text-text-muted">{me.email}</span>
                </span>
              </Link>
            </SheetContent>
          </Sheet>
          <OrgSwitcher orgs={orgs} activeTenantId={activeTenantId} allowed={allowed} />
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <CreateMenu commands={commands} stale={stale} />
            <Button variant="secondary" size="sm" aria-keyshortcuts="Control+K Meta+K" onClick={() => setPaletteOpen(true)}>
              <Search aria-hidden className="size-4" />
              <span className="sr-only sm:not-sr-only">{t("shell.search")}</span>
              <kbd aria-hidden className="hidden rounded-(--radius-sm) border border-border px-1 text-xs text-text-muted sm:inline">{apple ? t("shell.shortcutMac") : t("shell.shortcut")}</kbd>
            </Button>
            <AccountMenu key={themeKey} me={me} orgName={orgs.find((o) => o.tenantId === activeTenantId)?.name ?? ""} onSignOut={signOut} />
          </div>
        </header>
        {/* relative: hidden absolute elements (sr-only, Radix native selects) stay in this scroller, so the page itself never scrolls under the top bar. */}
        <main id="main" tabIndex={-1} className="relative min-w-0 flex-1 overflow-y-auto p-6 outline-hidden print:overflow-visible print:p-0">
          {/* The key: no form or dialog of the organization shown before is filled in here, also not from a page Next kept. */}
          <ShownOrgProvider key={org.tenantId} value={org}>{children}</ShownOrgProvider>
        </main>
      </div>
      {panel && (
        <aside className="hidden w-80 shrink-0 border-l border-border bg-surface-1 lg:block print:hidden">
          <ShownOrgProvider key={org.tenantId} value={org}>{panel}</ShownOrgProvider>
        </aside>
      )}
      <CommandPalette open={paletteOpen && !stale} onOpenChange={setPaletteOpen} commands={commands} />
      <StaleOrgDialog open={stale} outdated={outdated} orgName={orgs.find((o) => o.tenantId === activeTenantId)?.name ?? ""} />
    </div>
  );
}
