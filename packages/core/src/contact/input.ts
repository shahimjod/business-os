// Client-safe input checks shared by the module schemas.
import { z } from "zod";

/** Postgres rejects NUL in text, and NUL or half a surrogate pair in jsonb; the failed query would log the row's values. */
export const noNul = (v: string) => !v.includes("\u0000") && !/\p{Surrogate}/u.test(v);

/** For ISO dates and timestamps: zod accepts year 0, Postgres does not. */
export const hasRealYear = (iso: string) => !iso.startsWith("0000");

/** Optional nullable field: blank strings become null, undefined means "leave unchanged" on update. */
export const opt = <T extends z.ZodType>(s: T) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), s.nullable().optional());

export const idInput = z.object({ id: z.uuid() });
