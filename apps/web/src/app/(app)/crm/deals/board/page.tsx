import { NotFoundError, ValidationError, type RequestContext } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { getBoard } from "@orbit/module-crm/service";
import { EmptyState } from "@orbit/ui";
import { DealTabs } from "@/components/crm/deal-tabs";
import { guardPage } from "@/lib/settings-guard";
import { BoardView } from "./board-view";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

/** The requested pipeline, else the default one when it is unknown or archived; null when no pipeline is active. */
async function loadBoard(ctx: RequestContext, pipelineId: string | undefined) {
  try {
    return await getBoard(ctx, { pipelineId });
  } catch (e) {
    if (pipelineId && (e instanceof NotFoundError || e instanceof ValidationError)) return loadBoard(ctx, undefined);
    if (e instanceof NotFoundError) return null;
    throw e;
  }
}

export default async function DealsBoardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx, can } = await guardPage("crm.deal.read");
  const { pipeline } = await searchParams;
  const board = await loadBoard(ctx, typeof pipeline === "string" ? pipeline : undefined);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">{t("crm.deals")}</h1>
      <DealTabs active="board" />
      {board ? (
        <BoardView board={board} canCreate={can("crm.deal.create")} />
      ) : (
        // TODO(T5 merge): use t("crm.board.noPipeline") once en.ts has it.
        <EmptyState title={t("errors.last_pipeline")} />
      )}
    </div>
  );
}
