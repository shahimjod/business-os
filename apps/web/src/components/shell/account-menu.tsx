"use client";
import Link from "next/link";
import { Check, LogOut, UserRound } from "lucide-react";
import { initials } from "@orbit/core/contact";
import { t } from "@orbit/core/i18n";
import {
  Avatar,
  AvatarFallback,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  THEMES,
  useTheme,
  type ThemePreference,
} from "@orbit/ui";
import type { Me } from "@/lib/account";

/** The initials at the end of the top bar: who is signed in and where, the theme, and sign out. */
export function AccountMenu({ me, orgName, onSignOut }: { me: Me; orgName: string; onSignOut: () => void }) {
  const [theme, setTheme] = useTheme();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon">
          {/* Not an aria-label: the visible initials must be part of the name, for people who say what they see. */}
          <span className="sr-only">{t("shell.account", { name: me.name })}</span>
          <Avatar className="size-7">
            <AvatarFallback>{initials(me.name)}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="wrap-anywhere">
          <span className="block text-sm text-text">{me.name}</span>
          <span className="block font-normal">{me.email}</span>
          <span className="mt-1 block font-normal">{[me.role, orgName].filter(Boolean).join(" · ")}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup aria-label={t("shell.theme")} value={theme} onValueChange={(v) => setTheme(v as ThemePreference)}>
          <DropdownMenuLabel>{t("shell.theme")}</DropdownMenuLabel>
          {THEMES.map((o) => (
            <DropdownMenuRadioItem key={o} value={o} className="gap-2">
              <span className="flex size-4 items-center">
                <DropdownMenuItemIndicator>
                  <Check aria-hidden className="size-4" />
                </DropdownMenuItemIndicator>
              </span>
              {t(`shell.theme.${o}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings/account">
            <UserRound aria-hidden className="size-4" />
            {t("account.title")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onSignOut}>
          <LogOut aria-hidden className="size-4" />
          {t("shell.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
