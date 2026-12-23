import { and, eq } from "drizzle-orm";
import { companies, people } from "@orbit/db";
import { can, defineQuery, NotFoundError, readRecordTimeline, ValidationError, type RequestContext, type Timeline } from "@orbit/core";
import { z } from "zod";
import { visible } from "./service";

export { changedFields, type Timeline, type TimelineItem } from "@orbit/core";

const ENTITIES = { company: companies, person: people } as const;

const timelineInput = z.object({ entityType: z.enum(["company", "person"]), entityId: z.uuid(), cursor: z.string().max(256).optional() });

const timelineQuery = (kind: keyof typeof ENTITIES) =>
  defineQuery({
    name: `directory.timeline.${kind}`,
    permission: `directory.${kind}.read`,
    input: timelineInput,
    run: async ({ tx, ctx, input, scope }): Promise<Timeline> => {
      const table = ENTITIES[kind];
      const [record] = await tx
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.id, input.entityId), visible(ctx, scope, table.ownerId)));
      if (!record) throw new NotFoundError(kind); // out of scope looks the same as missing
      return readRecordTimeline(tx, ctx, { entityType: kind, entityId: input.entityId, cursor: input.cursor });
    },
  });

const queries = { company: timelineQuery("company"), person: timelineQuery("person") };

/** Record timeline: audit history plus notes and tasks of one company or person. Callers who cannot read the record get NotFoundError, never Forbidden. */
export async function getRecordTimeline(ctx: RequestContext, rawInput: unknown): Promise<Timeline> {
  const parsed = timelineInput.safeParse(rawInput);
  if (!parsed.success) throw new ValidationError(parsed.error.issues);
  const kind = parsed.data.entityType;
  if (!can(ctx.grants, `directory.${kind}.read`)) throw new NotFoundError(kind);
  return queries[kind](ctx, parsed.data);
}
