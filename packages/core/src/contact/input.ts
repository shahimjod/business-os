// Client-safe input checks.

/** Postgres rejects NUL in text and jsonb, and the failed query would log the row's values. */
export const noNul = (v: string) => !v.includes("\u0000");
