/** Pure calendar math on ISO date strings. All arithmetic is UTC on date-only values, so no DST or local-time effects. */
const DAY_MS = 86_400_000;

const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function validDay(s: string | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toMs(s)) && toIso(toMs(s)) === s;
}

/** `?month=YYYY-MM`; invalid or missing falls back to the month of `today`. */
export function parseMonth(s: string | undefined, today: string): string {
  return s && /^\d{4}-\d{2}$/.test(s) && validDay(`${s}-01`) ? s : today.slice(0, 7);
}

/** `?day=YYYY-MM-DD`; invalid or missing falls back to `today`. */
export function parseDay(s: string | undefined, today: string): string {
  return validDay(s) ? s : today;
}

export function addDays(day: string, n: number): string {
  return toIso(toMs(day) + n * DAY_MS);
}

/** Monday of the week containing `day`. */
function weekStart(day: string): string {
  const dow = new Date(toMs(day)).getUTCDay(); // 0 = Sunday
  return addDays(day, -((dow + 6) % 7));
}

export function weekDays(day: string): string[] {
  const start = weekStart(day);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** 6 rows x 7 ISO dates, Monday first, starting at the week containing the 1st. */
export function monthGrid(month: string): string[][] {
  const start = weekStart(`${month}-01`);
  return Array.from({ length: 6 }, (_, r) => Array.from({ length: 7 }, (_, c) => addDays(start, r * 7 + c)));
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** First and last cell of the 42-day grid. */
export function gridRange(month: string): { from: string; to: string } {
  const g = monthGrid(month);
  return { from: g[0]![0]!, to: g[5]![6]! };
}

export const monthFmt = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const rangeFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

/** "2026-12-21","2026-12-27" -> "Dec 21 – 27, 2026". */
export const weekRangeLabel = (from: string, to: string): string => rangeFmt.formatRange(Date.parse(from), Date.parse(to));
