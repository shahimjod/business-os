
import {
  NotFoundError,
  ValidationError,
  type RequestContext,
} from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { getCrmDashboard } from "@orbit/module-crm/service";
import { EmptyState } from "@orbit/ui";
import { BarCell } from "@/components/crm/bar-cell";
import { monthLabel, weekLabel } from "@/components/crm/dashboard-format";
import { formatTotals } from "@/components/crm/money";
import { PipelinePicker } from "@/components/crm/pipeline-picker";
import { memberNameMap } from "@/components/directory/members";
import { loadMemberOptions } from "@/lib/directory";
import { guardPage } from "@/lib/settings-guard";

export const instant = false;

async function loadDashboard(
  ctx: RequestContext,
  pipelineId: string | undefined,
) {
  try {
    return await getCrmDashboard(ctx, { pipelineId });
  } catch (e) {
    if (
      pipelineId &&
      (e instanceof NotFoundError || e instanceof ValidationError)
    ) {
      return loadDashboard(ctx, undefined);
    }

    if (e instanceof NotFoundError) return null;
    throw e;
  }
}

export default async function CrmOverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { ctx } = await guardPage("crm.deal.read");
  const { pipeline } = await searchParams;
  const pipelineId = typeof pipeline === "string" ? pipeline : undefined;

  const [dashboard, members] = await Promise.all([
    loadDashboard(ctx, pipelineId),
    loadMemberOptions(ctx).catch(() => []),
  ]);

  if (!dashboard) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="sr-only">{t("crm.dashboard.title")}</h1>
        <EmptyState title={t("crm.board.noPipeline")} />
      </div>
    );
  }

  const ownerNames = memberNameMap(members);

  const stageMax = Math.max(
    0,
    ...dashboard.byStage.map((stage) => stage.count),
  );

  const wonLostMax = Math.max(
    0,
    ...dashboard.wonLost.flatMap((month) => [month.won, month.lost]),
  );

  const ownerMax = Math.max(
    0,
    ...dashboard.byOwner.map((owner) => owner.count),
  );

  const activityMax = Math.max(
    0,
    ...dashboard.activity.weeks.map((week) => week.count),
  );

  const wonLostEmpty = dashboard.wonLost.every(
    (month) => month.won === 0 && month.lost === 0,
  );

  const ownerEmpty = dashboard.byOwner.every(
    (owner) => owner.count === 0,
  );

  const activityEmpty = dashboard.activity.total === 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-text">
          {t("crm.dashboard.title")}
        </h1>

        <PipelinePicker
          pipelines={dashboard.pipelines}
          current={dashboard.pipeline.id}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Pipeline by stage */}
        <section
          aria-labelledby="crm-dashboard-by-stage"
          className="rounded-(--radius-md) border border-border bg-surface-1 p-4"
        >
          <h2
            id="crm-dashboard-by-stage"
            className="text-base font-medium text-text"
          >
            {t("crm.dashboard.byStage")}
          </h2>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[28rem] text-sm">
              <caption className="sr-only">
                {t("crm.dashboard.byStage.caption", {
                  pipeline: dashboard.pipeline.name,
                })}
              </caption>
              <thead>
                <tr className="border-b border-border text-left text-text-muted">
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t("crm.dashboard.col.stage")}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t("crm.dashboard.col.deals")}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t("crm.dashboard.col.value")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {dashboard.byStage.map((stage) => (
                  <tr key={stage.stageId}>
                    <td className="px-3 py-2 text-text">
                      {stage.name}
                    </td>
                    <td className="px-3 py-2">
                      <BarCell
                        value={stage.count}
                        max={stageMax}
                        tone="accent"
                        label={String(stage.count)}
                      />
                    </td>
                    <td className="px-3 py-2 tabular-nums text-text">
                      {formatTotals(stage.totals) ||
                        t("crm.dashboard.none")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Won and lost */}
        <section
          aria-labelledby="crm-dashboard-won-lost"
          className="rounded-(--radius-md) border border-border bg-surface-1 p-4"
        >
          <h2
            id="crm-dashboard-won-lost"
            className="text-base font-medium text-text"
          >
            {t("crm.dashboard.wonLost")}
          </h2>

          {wonLostEmpty ? (
            <EmptyState
              title={t("crm.dashboard.empty")}
              description={t("crm.dashboard.emptyBody")}
            />
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[32rem] text-sm">
                <caption className="sr-only">
                  {t("crm.dashboard.wonLost.caption")}
                </caption>
                <thead>
                  <tr className="border-b border-border text-left text-text-muted">
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t("crm.dashboard.col.month")}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t("crm.dashboard.col.won")}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t("crm.dashboard.col.lost")}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t("crm.dashboard.col.wonValue")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {dashboard.wonLost.map((month) => (
                    <tr key={month.month}>
                      <td className="px-3 py-2 text-text">
                        {monthLabel(month.month)}
                      </td>
                      <td className="px-3 py-2">
                        <BarCell
                          value={month.won}
                          max={wonLostMax}
                          tone="success"
                          label={String(month.won)}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <BarCell
                          value={month.lost}
                          max={wonLostMax}
                          tone="danger"
                          label={String(month.lost)}
                        />
                      </td>
                      <td className="px-3 py-2 tabular-nums text-text">
                        {formatTotals(month.wonTotals) ||
                          t("crm.dashboard.none")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Open deals by owner */}
        <section
          aria-labelledby="crm-dashboard-by-owner"
          className="rounded-(--radius-md) border border-border bg-surface-1 p-4"
        >
          <h2
            id="crm-dashboard-by-owner"
            className="text-base font-medium text-text"
          >
            {t("crm.dashboard.byOwner")}
          </h2>

          {ownerEmpty ? (
            <EmptyState
              title={t("crm.dashboard.empty")}
              description={t("crm.dashboard.emptyBody")}
            />
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[28rem] text-sm">
                <caption className="sr-only">
                  {t("crm.dashboard.byOwner.caption")}
                </caption>
                <thead>
                  <tr className="border-b border-border text-left text-text-muted">
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t("crm.dashboard.col.owner")}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t("crm.dashboard.col.deals")}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t("crm.dashboard.col.value")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {dashboard.byOwner.map((owner) => (
                    <tr key={owner.ownerId}>
                      <td className="px-3 py-2 text-text">
                        {ownerNames.get(owner.ownerId) ??
                          t("crm.dashboard.unknownOwner")}
                      </td>
                      <td className="px-3 py-2">
                        <BarCell
                          value={owner.count}
                          max={ownerMax}
                          tone="accent"
                          label={String(owner.count)}
                        />
                      </td>
                      <td className="px-3 py-2 tabular-nums text-text">
                        {formatTotals(owner.totals) ||
                          t("crm.dashboard.none")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Deal activity */}
        <section
          aria-labelledby="crm-dashboard-activity"
          className="rounded-(--radius-md) border border-border bg-surface-1 p-4"
        >
          <h2
            id="crm-dashboard-activity"
            className="text-base font-medium text-text"
          >
            {t("crm.dashboard.activity")}
          </h2>

          {activityEmpty ? (
            <EmptyState
              title={t("crm.dashboard.empty")}
              description={t("crm.dashboard.emptyBody")}
            />
          ) : (
            <>
              <p className="mt-3 text-xl font-medium tabular-nums text-text">
                {t("crm.dashboard.activity.total", {
                  count: dashboard.activity.total,
                })}
              </p>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[24rem] text-sm">
                  <caption className="sr-only">
                    {t("crm.dashboard.activity.caption")}
                  </caption>
                  <thead>
                    <tr className="border-b border-border text-left text-text-muted">
                      <th scope="col" className="px-3 py-2 font-medium">
                        {t("crm.dashboard.col.week")}
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        {t("crm.dashboard.col.changes")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {dashboard.activity.weeks.map((week) => (
                      <tr key={week.weekStart}>
                        <td className="px-3 py-2 text-text">
                          {weekLabel(week.weekStart)}
                        </td>
                        <td className="px-3 py-2">
                          <BarCell
                            value={week.count}
                            max={activityMax}
                            tone="accent"
                            label={String(week.count)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>

      <p className="text-xs text-text-muted">
        {t("crm.dashboard.perCurrency")}
      </p>
    </div>
  );
}
