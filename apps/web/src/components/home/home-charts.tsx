"use client";
import { useId, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Check, ChevronDown, Handshake, SlidersHorizontal, TrendingDown, TrendingUp } from "lucide-react";
import { t, type MessageKey } from "@orbit/core/i18n";
import {
  cn,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  focusRing,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@orbit/ui";
import { barPercent, monthLabel } from "@/components/crm/dashboard-format";
import { CountUp } from "./count-up";
import { averageOf, CHART_IDS, growth, homeMoney, otherTotals, runningTotals, shortMoney, sumTotals, totalIn, VIEWS, type ChartId, type Choices, type HomeDeals } from "./home-data";
import { SpotlightCard } from "./spotlight-card";
import { useChoices } from "./use-choices";

const loading = () => <Skeleton className="h-full min-h-40 w-full" />;
const AmountPlot = dynamic(() => import("./plots").then((m) => m.AmountPlot), { ssr: false, loading });
const WonLostPlot = dynamic(() => import("./plots").then((m) => m.WonLostPlot), { ssr: false, loading });
const RingPlot = dynamic(() => import("./plots").then((m) => m.RingPlot), { ssr: false, loading });

const button = `orbit-transition inline-flex h-11 items-center gap-1.5 rounded-(--radius-sm) border border-border-strong bg-surface-1 px-3 text-sm hover:bg-surface-2 lg:h-8 ${focusRing}`;
const menuRow = "h-11 lg:h-8";

/** The two big cards and the charts. One currency choice drives all amounts. */
export function HomeCharts({ pipeline, deals }: { pipeline: string; deals: HomeDeals }) {
  const [currency, setCurrency] = useState(deals.currencies[0]!);
  const [choices, change] = useChoices();
  const cur = deals.currencies.includes(currency) ? currency : deals.currencies[0]!;
  const others = choices.shown.filter((id) => id !== "won");
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
        <OpenCard pipeline={pipeline} deals={deals} currency={cur} />
        <WonCard deals={deals} currency={cur} />
      </div>
      <section aria-labelledby="charts-heading" className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center gap-2">
          <h2 id="charts-heading" className="mr-auto text-sm font-semibold">
            {t("home.charts")}
          </h2>
          {deals.currencies.length > 1 && (
            <Select value={cur} onValueChange={setCurrency}>
              <SelectTrigger aria-label={t("home.chart.currency")} className="h-11 w-24 lg:h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {deals.currencies.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger aria-label={t("home.charts.viewLabel")} className={button}>
              <SlidersHorizontal aria-hidden className="size-4" />
              {t("home.charts.view")}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t("home.charts.choose")}</DropdownMenuLabel>
              {CHART_IDS.map((id) => (
                <CheckRow key={id} checked={choices.shown.includes(id)} onChange={(on) => change({ shown: CHART_IDS.filter((x) => (x === id ? on : choices.shown.includes(x))) })}>
                  {t(`home.chart.${id}`)}
                </CheckRow>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {choices.shown.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {choices.shown.includes("won") && <WonChart deals={deals} currency={cur} choices={choices} change={change} />}
            {others.map((id, i) => {
              const wide = others.length % 2 === 1 && i === others.length - 1;
              const props = { deals, currency: cur, choices, change, wide };
              return id === "stages" ? <StagesChart key={id} {...props} /> : id === "wonLost" ? <WonLostChart key={id} {...props} /> : <OwnersChart key={id} {...props} />;
            })}
          </div>
        ) : (
          <div className="rounded-(--radius-md) border border-border bg-surface-1">
            <EmptyState title={t("home.charts.noneChosen")} description={t("home.charts.noneChosenBody")} />
          </div>
        )}
      </section>
    </>
  );
}

function BigCard(props: { label: string; icon: ReactNode; amount: bigint; currency: string; also: string; children: ReactNode }) {
  return (
    <SpotlightCard>
      <div className="flex items-center justify-between text-sm text-text-muted">
        <h2>{props.label}</h2>
        {props.icon}
      </div>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
        <CountUp amount={props.amount} currency={props.currency} />
      </p>
      <p className="mt-1 text-sm text-text-muted">{props.children}</p>
      {props.also && <p className="mt-0.5 text-sm text-text-muted tabular-nums">{t("home.alsoIn", { totals: props.also })}</p>}
    </SpotlightCard>
  );
}

function OpenCard({ pipeline, deals, currency }: { pipeline: string; deals: HomeDeals; currency: string }) {
  const totals = sumTotals(deals.stages.map((s) => s.totals));
  const count = deals.stages.reduce((n, s) => n + s.count, 0);
  return (
    <BigCard label={t("home.openDeals")} icon={<Handshake aria-hidden className="size-4" />} amount={totalIn(totals, currency)} currency={currency} also={otherTotals(totals, currency)}>
      {t("home.openDeals.count", { count, pipeline })}
    </BigCard>
  );
}

function WonCard({ deals, currency }: { deals: HomeDeals; currency: string }) {
  const [before, now] = deals.months.slice(-2).map((m) => m.wonTotals);
  const amount = totalIn(now ?? [], currency);
  const last = totalIn(before ?? [], currency);
  const pct = growth(amount, last);
  const line =
    amount === 0n
      ? t("home.won.none")
      : pct === null
        ? t("home.won.new")
        : pct === 0
          ? t("home.won.same")
          : t(pct > 0 ? "home.won.up" : "home.won.down", { n: Math.abs(pct) });
  const Trend = pct !== null && pct < 0 ? TrendingDown : TrendingUp;
  return (
    <BigCard label={t("home.won")} icon={<Trend aria-hidden className="size-4" />} amount={amount} currency={currency} also={otherTotals(now ?? [], currency)}>
      <span className={amount > 0n && pct !== null && pct > 0 ? "text-success" : undefined}>{line}</span>
    </BigCard>
  );
}

type ChartProps = { deals: HomeDeals; currency: string; choices: Choices; change: (c: Partial<Choices>) => void; wide?: boolean };

const Mark = () => (
  <span className="flex size-4 items-center">
    <DropdownMenuItemIndicator>
      <Check aria-hidden className="size-4" />
    </DropdownMenuItemIndicator>
  </span>
);
const CheckRow = (props: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) => (
  <DropdownMenuCheckboxItem checked={props.checked} onCheckedChange={(v) => props.onChange(v === true)} className={menuRow}>
    <Mark />
    {props.children}
  </DropdownMenuCheckboxItem>
);
function RadioRows<T extends string>(props: { label: string; value: T; options: readonly T[]; text: (o: T) => string; onChange: (v: T) => void }) {
  return (
    <DropdownMenuRadioGroup aria-label={props.label} value={props.value} onValueChange={(v) => props.onChange(v as T)}>
      <DropdownMenuLabel>{props.label}</DropdownMenuLabel>
      {props.options.map((o) => (
        <DropdownMenuRadioItem key={o} value={o} className={menuRow}>
          <Mark />
          {props.text(o)}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/** One chart with its own type menu. The table is always in the page: for everyone as a view, otherwise for screen readers. */
function ChartCard<K extends ChartId>(
  props: ChartProps & { id: K; lead?: ReactNode; more?: ReactNode; empty: { title: string; body: string } | null; table: { head: string[]; rows: string[][] }; children: ReactNode },
) {
  const { id, choices } = props;
  const heading = useId();
  const title = t(`home.chart.${id}` as MessageKey);
  const view = choices[id] as string;
  const viewName = (v: string) => t(`home.chart.view.${v}` as MessageKey);
  const isTable = view === "table";
  return (
    <section aria-labelledby={heading} className={cn("flex min-w-0 flex-col rounded-(--radius-md) border border-border bg-surface-1 p-4", (props.wide || id === "won") && "md:col-span-2")}>
      <div className="flex items-center justify-between gap-2">
        <h3 id={heading} className="min-w-0 text-sm font-semibold">
          {title}
        </h3>
        {!props.empty && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger aria-label={t("home.chart.type", { view: viewName(view), chart: title })} className={`${button} shrink-0`}>
              {viewName(view)}
              <ChevronDown aria-hidden className="size-4 text-text-muted" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <RadioRows<string> label={t("home.chart.showAs")} value={view} options={VIEWS[id]} text={viewName} onChange={(v) => props.change({ [id]: v })} />
              {props.more}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {props.empty ? (
        <EmptyState title={props.empty.title} description={props.empty.body} />
      ) : (
        <>
          {props.lead}
          {!isTable && <div className="mt-3 flex-1">{props.children}</div>}
          <div className={isTable ? "mt-3" : "sr-only"}>
            <table className="w-full text-sm">
              <caption className="sr-only">{title}</caption>
              <thead>
                <tr className="text-left text-text-muted">
                  {props.table.head.map((h, i) => (
                    <th key={h} scope="col" className={cn("py-1.5 font-normal", i > 0 && "text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {props.table.rows.map((r, n) => (
                  <tr key={n} className="border-t border-border">
                    {r.map((c, i) =>
                      i === 0 ? (
                        <th key={i} scope="row" className="py-1.5 text-left font-normal">
                          {c}
                        </th>
                      ) : (
                        <td key={i} className="py-1.5 text-right tabular-nums">
                          {c}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function WonChart(props: ChartProps) {
  const { deals, currency, choices, change } = props;
  const amounts = deals.months.map((m) => totalIn(m.wonTotals, currency));
  const total = amounts.reduce((a, b) => a + b, 0n);
  const view = choices.won;
  const values = view === "sum" ? runningTotals(amounts) : amounts;
  const average = averageOf(amounts);
  const showAverage = choices.average && view !== "sum"; // the average of months says nothing about a running total
  return (
    <ChartCard
      {...props}
      id="won"
      empty={deals.months.some((m) => m.wonTotals.some((x) => x.amount !== 0n)) ? null : { title: t("home.chart.empty.won"), body: t("home.chart.empty.wonBody") }}
      lead={
        <p className="mt-1 text-sm text-text-muted">
          <span className="mr-1.5 text-lg font-semibold text-text tabular-nums">{homeMoney(total, currency)}</span>
          {t("home.chart.won.period")}
          {showAverage && ` · ${t("home.chart.averageIs", { amount: homeMoney(average, currency) })}`}
        </p>
      }
      more={
        view !== "table" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t("home.chart.add")}</DropdownMenuLabel>
            {view !== "sum" && (
              <CheckRow checked={choices.average} onChange={(average) => change({ average })}>
                {t("home.chart.average")}
              </CheckRow>
            )}
            <CheckRow checked={choices.amounts} onChange={(amounts) => change({ amounts })}>
              {t("home.chart.amounts")}
            </CheckRow>
          </>
        )
      }
      table={{
        head: [t("home.chart.month"), t("home.chart.wonColumn"), t("home.chart.view.sum")],
        rows: deals.months.map((m, i) => [monthLabel(m.month), homeMoney(amounts[i]!, currency), homeMoney(runningTotals(amounts)[i]!, currency)]),
      }}
    >
      <div className="h-[220px]">
        <AmountPlot
          name={t("home.chart.won")}
          kind={view === "bars" || view === "line" ? view : "area"}
          amounts={choices.amounts}
          average={showAverage ? Number(average) : undefined}
          tick={(v) => shortMoney(v, currency)}
          rows={deals.months.map((m, i) => ({
            month: shortMonth(m.month),
            value: Number(values[i]!),
            tip: `${monthLabel(m.month)}: ${homeMoney(values[i]!, currency)}`,
            label: shortMoney(Number(values[i]!), currency),
          }))}
        />
      </div>
    </ChartCard>
  );
}

const monthFmt = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
const shortMonth = (m: string) => monthFmt.format(Date.parse(`${m}-01`));

function WonLostChart(props: ChartProps) {
  const { months } = props.deals;
  const view = props.choices.wonLost;
  return (
    <ChartCard
      {...props}
      id="wonLost"
      empty={months.some((m) => m.won + m.lost > 0) ? null : { title: t("home.chart.empty.wonLost"), body: t("home.chart.empty.wonLostBody") }}
      lead={
        view !== "table" && (
          <ul aria-hidden className="mt-1 flex gap-4 text-sm text-text-muted">
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-xs bg-(--chart-1)" />
              {t("home.chart.wonColumn")}
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-xs bg-(--chart-2)" />
              {t("home.chart.lostColumn")}
            </li>
          </ul>
        )
      }
      table={{
        head: [t("home.chart.month"), t("home.chart.wonColumn"), t("home.chart.lostColumn")],
        rows: months.map((m) => [monthLabel(m.month), String(m.won), String(m.lost)]),
      }}
    >
      <div className="h-[200px]">
        <WonLostPlot
          name={t("home.chart.wonLost")}
          kind={view === "table" ? "side" : view}
          rows={months.map((m) => ({ month: shortMonth(m.month), won: m.won, lost: m.lost, tip: t("home.chart.wonLostTip", { month: monthLabel(m.month), won: m.won, lost: m.lost }) }))}
        />
      </div>
    </ChartCard>
  );
}

type Part = { id: string; label: string; value: number; text: string; fill: string };
/** Ordered steps of one hue, however many there are. */
const ramp = (i: number, n: number) => `color-mix(in oklab, var(--chart-ramp-to) ${n > 1 ? Math.round((i / (n - 1)) * 100) : 50}%, var(--chart-ramp-from))`;

function StagesChart(props: ChartProps) {
  const { deals, currency, choices, change } = props;
  const byValue = choices.measure === "value";
  const total = totalIn(sumTotals(deals.stages.map((s) => s.totals)), currency);
  const count = deals.stages.reduce((n, s) => n + s.count, 0);
  const parts = deals.stages.map((s, i): Part => {
    const amount = totalIn(s.totals, currency);
    return { id: s.id, label: s.name, value: byValue ? Number(amount) : s.count, text: byValue ? homeMoney(amount, currency) : String(s.count), fill: ramp(i, deals.stages.length) };
  });
  return (
    <ChartCard
      {...props}
      id="stages"
      empty={count ? null : { title: t("home.chart.empty.open"), body: t("home.chart.empty.openBody") }}
      more={
        choices.stages !== "table" && (
          <>
            <DropdownMenuSeparator />
            <RadioRows label={t("home.chart.measure")} value={choices.measure} options={["count", "value"]} text={(m) => t(`home.chart.measure.${m}`)} onChange={(measure) => change({ measure })} />
          </>
        )
      }
      table={{
        head: [t("home.chart.stage"), t("home.chart.measure.count"), t("home.chart.measure.value")],
        rows: deals.stages.map((s) => [s.name, String(s.count), homeMoney(totalIn(s.totals, currency), currency)]),
      }}
    >
      <Parts name={t("home.chart.stages")} parts={parts} view={choices.stages} center={byValue ? shortMoney(Number(total), currency) : String(count)} />
    </ChartCard>
  );
}

function OwnersChart(props: ChartProps) {
  const { owners } = props.deals;
  const count = owners.reduce((n, o) => n + o.count, 0);
  const view = props.choices.owners;
  return (
    <ChartCard
      {...props}
      id="owners"
      empty={count ? null : { title: t("home.chart.empty.open"), body: t("home.chart.empty.openBody") }}
      table={{ head: [t("home.chart.owner"), t("home.chart.measure.count")], rows: owners.map((o) => [o.name, String(o.count)]) }}
    >
      <Parts
        name={t("home.chart.owners")}
        view={view}
        center={String(count)}
        parts={owners.map((o, i) => ({ id: o.id, label: o.name, value: o.count, text: String(o.count), fill: view === "ring" ? ramp(i, owners.length) : "var(--chart-1)" }))}
      />
    </ChartCard>
  );
}

/** Parts of a whole. The names and numbers are text beside the shapes, so the shapes need no words of their own (the table has them). */
function Parts({ name, parts, view, center }: { name: string; parts: Part[]; view: string; center: string }) {
  const max = Math.max(...parts.map((p) => p.value));
  if (view === "ring" && max > 0) {
    return (
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="relative mx-auto size-36 shrink-0">
          <RingPlot name={name} rows={parts.map((p) => ({ value: p.value, fill: p.fill, tip: `${p.label}: ${p.text}` }))} />
          <p aria-hidden className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-semibold tabular-nums">{center}</span>
            <span className="text-xs text-text-muted">{t("home.chart.openCount")}</span>
          </p>
        </div>
        <ul aria-hidden className="min-w-40 flex-1 text-sm">
          {parts.map((p) => (
            <li key={p.id} className="flex items-center gap-2 py-1">
              <span className="size-2.5 shrink-0 rounded-xs" style={{ background: p.fill }} />
              <span className="min-w-0 truncate">{p.label}</span>
              <span className="ml-auto tabular-nums">{p.text}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const funnel = view === "funnel";
  return (
    <ul aria-hidden className="flex flex-col gap-2.5 text-sm">
      {parts.map((p) => (
        <li key={p.id}>
          <div className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{p.label}</span>
            <span className="tabular-nums">{p.text}</span>
          </div>
          <div className={cn("mt-1 flex h-3", funnel && "h-6 justify-center")}>
            <span className={funnel ? "rounded-(--radius-sm)" : "rounded-r-(--radius-sm)"} style={{ width: `${barPercent(p.value, max)}%`, background: p.fill }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
