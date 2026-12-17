"use client";
import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "./button";

export type ThemePreference = "light" | "dark" | "system";
export const THEME_STORAGE_KEY = "orbit-theme";
const ORDER: ThemePreference[] = ["light", "dark", "system"];
const prefersDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

/** Writes the resolved theme to <html data-theme>; "system" follows prefers-color-scheme. */
export function applyTheme(pref: ThemePreference) {
  document.documentElement.dataset.theme = pref === "system" ? (prefersDark() ? "dark" : "light") : pref;
}

export function ThemeToggle({ labels = { light: "Light", dark: "Dark", system: "System", theme: "Theme" } }: { labels?: Record<ThemePreference | "theme", string> }) {
  const [pref, setPref] = React.useState<ThemePreference>("system");

  React.useEffect(() => {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    setPref(ORDER.includes(stored as ThemePreference) ? (stored as ThemePreference) : "system");
  }, []);

  React.useEffect(() => {
    applyTheme(pref);
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [pref]);

  const next = ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length]!;
  const Icon = pref === "light" ? Sun : pref === "dark" ? Moon : Monitor;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`${labels.theme}: ${labels[pref]}`}
      onClick={() => {
        localStorage.setItem(THEME_STORAGE_KEY, next);
        setPref(next);
      }}
    >
      <Icon aria-hidden className="size-4" />
    </Button>
  );
}
