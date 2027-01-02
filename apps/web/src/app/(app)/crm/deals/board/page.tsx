import { NotFoundError, ValidationError, type RequestContext } from "@orbit/core";
import { customFieldFilters } from "@orbit/core/custom-fields";
import { t } from "@orbit/core/i18n";
import { dealViewQuery, getBoard, listPipelines } from "@orbit/module-crm/service";
import { EmptyState } from "@orbit/ui";
import { DealTabs } from "@/components/crm/deal-tabs";
import { loadCustomFields } from "@/components/custom-fields/load";
import { parseView } from "@/components/directory/parse-view";
import { guardPage } from "@/lib/settings-guard";
import { loadCurrencies } from "../load";
import { BoardView } from "./board-view";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

/** The requested pipeline, else the default one when it is unknown or archived; null when no pipeline is active. */
async function loadBoard(ctx: RequestContext, pipelineId: string | undefined, cf: string[] | undefined) {
  try {
    return await getBoard(ctx, { pipelineId, cf });
  } catch (e) {
    if (pipelineId && (e instanceof NotFoundError || e instanceof ValidationError)) return loadBoard(ctx, undefined, cf);
    if (e instanceof NotFoundError) return null;
    throw e;
  }
}

export default async function DealsBoardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx, can } = await guardPage("crm.deal.read");
  const sp = await searchParams;
  const { pipeline } = sp;
  const customFields = await loadCustomFields(ctx, "deal");
  const usable = customFieldFilters(customFields.defs, parseView(dealViewQuery, sp).cf).map((f) => f.entry);
  const cf = usable.length ? usable : undefined;
  const board = await loadBoard(ctx, typeof pipeline === "string" ? pipeline : undefined, cf);
  const [pipelines, currencies] = board && can("crm.deal.create") ? await Promise.all([listPipelines(ctx, {}), loadCurrencies(ctx)]) : [];
  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">{t("crm.deals")}</h1>
      <DealTabs active="board" />
      {board ? (
        <BoardView
          board={board}
          newDeal={pipelines && currencies && { pipelines, currencies, canCreateLinks: { company: can("directory.company.create"), person: can("directory.person.create") } }}
          fields={customFields}
          pipeline={typeof pipeline === "string" ? board.pipeline.id : undefined}
          cf={cf}
        />
      ) : (
        <EmptyState title={t("crm.board.noPipeline")} />
      )}
    </div>
  );
}
