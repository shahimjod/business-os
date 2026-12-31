// fixed locale and zone: SSR and client must agree
const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" });

/** A calendar date (YYYY-MM-DD). */
export const formatDate = (date: string): string => DATE.format(Date.parse(date));
export const monthName = (month: number): string => MONTH.format(Date.UTC(2000, month - 1, 1));
