// Server-side helpers shared by the module services.
import { z } from "zod";
import { hasRealYear, noNul } from "../contact/input";
import type { RequestContext } from "./context";
import { ForbiddenError, ValidationError } from "./errors";

export const invalid = (path: string, message: string): ValidationError =>
  new ValidationError([{ code: "custom", path: [path], message, input: undefined }]);

/** The signed-in user id of `module`'s caller. */
export const actorFor =
  (module: string) =>
  (ctx: RequestContext): string => {
    if (!ctx.userId) throw new ForbiddenError(`${module}: a signed-in user is required`);
    return ctx.userId;
  };

/** Drops undefined values. */
export const defined = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

/** ILIKE "contains", with the pattern characters of `q` taken literally. */
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

type Sort = "name" | "created";
type Dir = "asc" | "desc";
const listCursorShape = z.tuple([z.enum(["name", "created"]), z.enum(["asc", "desc"]), z.string().refine(noNul), z.uuid()]);

export const encodeListCursor = (sort: Sort, dir: Dir, key: string, id: string) => Buffer.from(JSON.stringify([sort, dir, key, id])).toString("base64url");

/** [keyValue, id]; a cursor from another sort or direction is invalid, never reinterpreted. */
export function decodeListCursor(cursor: string, sort: Sort, dir: Dir): [string, string] {
  try {
    const r = listCursorShape.safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
    if (r.success && r.data[0] === sort && r.data[1] === dir && (sort === "name" || z.iso.datetime().refine(hasRealYear).safeParse(r.data[2]).success)) {
      return [r.data[2], r.data[3]];
    }
  } catch {
    // fall through
  }
  throw invalid("cursor", "invalid cursor");
}
