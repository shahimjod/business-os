"use client";
import * as React from "react";

export const THEMES = ["light", "dark", "system"] as const;
export type ThemePreference = (typeof THEMES)[number];
export const THEME_STORAGE_KEY = "orbit-theme";
const prefersDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

/** Writes the resolved theme to <html data-theme>; "system" follows prefers-color-scheme. */
export function applyTheme(pref: ThemePreference) {
  document.documentElement.dataset.theme = pref === "system" ? (prefersDark() ? "dark" : "light") : pref;
}

/** The theme chosen in this browser, and the function that changes and keeps it. */
export function useTheme(): [ThemePreference, (pref: ThemePreference) => void] {
  const [pref, setPref] = React.useState<ThemePreference>("system");

  React.useEffect(() => {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    setPref(THEMES.includes(stored as ThemePreference) ? (stored as ThemePreference) : "system");
  }, []);

  React.useEffect(() => {
    applyTheme(pref);
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [pref]);

  const choose = (next: ThemePreference) => {
    localStorage.setItem(THEME_STORAGE_KEY, next);
    setPref(next);
  };
  return [pref, choose];
}
