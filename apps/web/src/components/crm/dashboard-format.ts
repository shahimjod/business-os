/** 0 when max is 0; otherwise round(value / max * 100), at least 2 when value > 0 (a visible sliver). */
export function barPercent(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.min(100, Math.max(2, Math.round((value / max) * 100)));
}

const monthFmt = new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" });
const weekFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** "2026-12" -> "Dec 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map((p) => parseInt(p, 10)) as [number, number];
  return monthFmt.format(new Date(Date.UTC(y, m - 1, 1)));
}

/** "2026-12-21" -> "21 Dec". */
export function weekLabel(monday: string): string {
  return weekFmt.format(new Date(`${monday}T00:00:00Z`));
}