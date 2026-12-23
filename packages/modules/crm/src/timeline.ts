import { and, eq } from "drizzle-orm";
import { deals } from "@orbit/db";
import { can, defineQuery, NotFoundError, readRecordTimeline, ValidationError, type RequestContext, type Timeline } from "@orbit/core";
import { visible } from "@orbit/module-directory/service";
import { z } from "zod";

export type { Timeline, TimelineItem } from "@orbit/core";

const timelineInput = z.object({ dealId: z.uuid(), cursor: z.string().max(256).optional() });

const query = defineQuery({
  name: "crm.deal.timeline",
  permission: "crm.deal.read",
  input: timelineInput,
  run: async ({ tx, ctx, input, scope }): Promise<Timeline> => {
    const [d] = await tx
      .select({ id: deals.id })
      .from(deals)
      .where(and(eq(deals.id, input.dealId), visible(ctx, scope, deals.ownerId)));
    if (!d) throw new NotFoundError("deal"); // out of scope looks the same as missing
    return readRecordTimeline(tx, ctx, { entityType: "deal", entityId: input.dealId, cursor: input.cursor });
  },
});

/** Record timeline: audit history plus notes and tasks of one deal. Callers who cannot read it get NotFoundError, never Forbidden. */
export async function getDealTimeline(ctx: RequestContext, input: { dealId: string; cursor?: string }): Promise<Timeline> {
  const parsed = timelineInput.safeParse(input);
  if (!parsed.success) throw new ValidationError(parsed.error.issues);
  if (!can(ctx.grants, "crm.deal.read")) throw new NotFoundError("deal");
  return query(ctx, parsed.data);
}
