"use client";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Menu, Search } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { applyTheme, Button, Sheet, SheetContent, SheetTitle, ThemeToggle, THEME_STORAGE_KEY } from "@orbit/ui";
import { switchOrgAction } from "@/app/(app)/actions";
import { authClient } from "@/lib/auth-client";
import { CommandPalette } from "./command-palette";
import { registerCommand, useCommands, visibleCommands, type Command } from "./command-registry";
import { ModuleRail } from "./module-rail";
import { settingsNav } from "./nav-registry";
import { OrgSwitcher, type OrgOption } from "./org-switcher";
import { Sidebar } from "./sidebar";

export type AppShellProps = {
  orgs: OrgOption[];
  activeTenantId: string;
  /** Shell permissions the user holds (resolved server-side). */
  allowed: string[];
  /** Optional right panel (record detail / assistant). */
  panel?: ReactNode;
  children: ReactNode;
};

const themeLabels = {
  light: t("shell.theme.light"),
  dark: t("shell.theme.dark"),
  system: t("shell.theme.system"),
  theme: t("shell.theme"),
};

const noSubscribe = () => () => {};
const isApple = () => /Mac|iPhone|iPad/.test(navigator.platform);

export function AppShell({ orgs, activeTenantId, allowed, panel, children }: AppShellProps) {
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [themeKey, setThemeKey] = useState(0);
  const commands = visibleCommands(useCommands(), allowed);
  // Server render and hydration use the Ctrl hint; Apple platforms switch to ⌘ right after, without a mismatch.
  const apple = useSyncExternalStore(noSubscribe, isApple, () => false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const builtins: Command[] = [
      ...settingsNav.map((s) => ({
        id: `go:${s.href}`,
        label: t("palette.go", { name: t(s.label) }),
        keywords: [t("nav.settings")],
        permission: s.permission,
        perform: () => router.push(s.href),
      })),
      { id: "member.invite", label: t("palette.inviteMember"), permission: "org.member.invite", perform: () => router.push("/settings/members?invite=1") },
      { id: "team.create", label: t("palette.createTeam"), permission: "org.team.manage", perform: () => router.push("/settings/teams?create=1") },
      ...orgs
        .filter((o) => o.tenantId !== activeTenantId)
        .map((o) => ({ id: `org:${o.tenantId}`, label: t("palette.switchOrg", { name: o.name }), perform: () => void switchOrgAction(o.tenantId) })),
      {
        id: "theme.toggle",
        label: t("palette.toggleTheme"),
        perform: () => {
          const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
          localStorage.setItem(THEME_STORAGE_KEY, next);
          applyTheme(next);
          setThemeKey((k) => k + 1); // remount ThemeToggle so its icon reads the new preference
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
    <div className="flex h-dvh bg-bg text-text">
      <a href="#main" className="sr-only rounded-(--radius-sm) bg-surface-1 px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50">
        {t("shell.skip")}
      </a>
      <ModuleRail allowed={allowed} className="hidden md:block" />
      <Sidebar allowed={allowed} className="hidden md:block" />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-surface-1 px-3">
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <Button variant="ghost" size="icon" aria-label={t("shell.openNav")} className="md:hidden" onClick={() => setDrawerOpen(true)}>
              <Menu aria-hidden className="size-4" />
            </Button>
            <SheetContent side="left" closeLabel={t("common.close")} aria-describedby={undefined} className="max-w-72 gap-2 p-4">
              <SheetTitle>{t("shell.navTitle")}</SheetTitle>
              <ModuleRail allowed={allowed} variant="drawer" onNavigate={() => setDrawerOpen(false)} />
              <Sidebar allowed={allowed} onNavigate={() => setDrawerOpen(false)} className="w-auto border-0 border-t bg-transparent px-0" />
            </SheetContent>
          </Sheet>
          <OrgSwitcher orgs={orgs} activeTenantId={activeTenantId} />
          <div className="ml-auto flex items-center gap-1">
            <Button variant="secondary" size="sm" aria-keyshortcuts="Control+K Meta+K" onClick={() => setPaletteOpen(true)}>
              <Search aria-hidden className="size-4" />
              <span className="sr-only sm:not-sr-only">{t("shell.search")}</span>
              <kbd aria-hidden className="hidden rounded-(--radius-sm) border border-border px-1 text-xs text-text-muted sm:inline">{apple ? t("shell.shortcutMac") : t("shell.shortcut")}</kbd>
            </Button>
            <ThemeToggle key={themeKey} labels={themeLabels} />
            <Button variant="ghost" size="icon" aria-label={t("shell.signOut")} onClick={signOut}>
              <LogOut aria-hidden className="size-4" />
            </Button>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto p-6 outline-hidden">
          {children}
        </main>
      </div>
      {panel && <aside className="hidden w-80 shrink-0 border-l border-border bg-surface-1 lg:block">{panel}</aside>}
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} commands={commands} />
    </div>
  );
}
