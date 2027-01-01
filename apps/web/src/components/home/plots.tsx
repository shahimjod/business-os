"use client";
// The only file that loads Recharts; home-charts.tsx imports it on demand.
import { Area, Bar, CartesianGrid, ComposedChart, LabelList, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const axis = { tickLine: false, axisLine: false, tick: { fill: "var(--text-muted)", fontSize: 12 } } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--border)" />;
const margin = { top: 20, right: 12, bottom: 0, left: 0 };
const line = { type: "linear", strokeWidth: 2, activeDot: { r: 5 } } as const;

type Payload = { payload?: { tip: string } };
const Tip = ({ active, payload }: { active?: boolean; payload?: readonly Payload[] }) => {
  const tip = active && payload?.[0]?.payload?.tip;
  return tip ? <p className="rounded-(--radius-sm) border border-border bg-surface-1 px-2.5 py-1.5 text-xs text-text tabular-nums shadow-md">{tip}</p> : null;
};

/** `value` is a drawing size; `tip` and `label` are the exact texts. */
export type AmountRow = { month: string; value: number; tip: string; label: string };

export function AmountPlot(props: { name: string; rows: AmountRow[]; kind: "area" | "bars" | "line"; tick: (v: number) => string; average?: number; amounts: boolean }) {
  const labels = props.amounts && <LabelList dataKey="label" position="top" fill="var(--text)" fontSize={12} />;
  const dot = { r: 4, fill: "var(--chart-1)", stroke: "var(--surface-1)", strokeWidth: 2, fillOpacity: 1 };
  return (
    <ResponsiveContainer width="100%" height={220}>
      <ComposedChart data={props.rows} margin={margin} title={props.name}>
        {grid}
        <XAxis dataKey="month" {...axis} padding={props.kind === "bars" ? undefined : { left: 16, right: 16 }} />
        <YAxis width={56} tickCount={5} tickFormatter={props.tick} {...axis} />
        <Tooltip content={<Tip />} cursor={{ fill: "var(--surface-2)", stroke: "var(--border)" }} />
        {props.kind === "area" && (
          <Area dataKey="value" {...line} stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.14} dot={dot}>
            {labels}
          </Area>
        )}
        {props.kind === "line" && (
          <Line dataKey="value" {...line} stroke="var(--chart-1)" dot={dot}>
            {labels}
          </Line>
        )}
        {props.kind === "bars" && (
          <Bar dataKey="value" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={40}>
            {labels}
          </Bar>
        )}
        {props.average !== undefined && <ReferenceLine y={props.average} stroke="var(--text-muted)" strokeDasharray="4 4" />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export type WonLostRow = { month: string; won: number; lost: number; tip: string };

export function WonLostPlot({ name, rows, kind }: { name: string; rows: WonLostRow[]; kind: "side" | "stack" | "line" }) {
  const stackId = kind === "stack" ? "all" : undefined;
  const bar = { maxBarSize: 24, stroke: "var(--surface-1)", strokeWidth: 1 };
  return (
    <ResponsiveContainer width="100%" height={200}>
      <ComposedChart data={rows} margin={{ ...margin, top: 8 }} barGap={2} title={name}>
        {grid}
        <XAxis dataKey="month" {...axis} padding={kind === "line" ? { left: 16, right: 16 } : undefined} />
        <YAxis width={28} allowDecimals={false} {...axis} />
        <Tooltip content={<Tip />} cursor={{ fill: "var(--surface-2)", stroke: "var(--border)" }} />
        {kind === "line" ? (
          <>
            <Line dataKey="won" {...line} stroke="var(--chart-1)" dot={{ r: 4, fill: "var(--chart-1)" }} />
            <Line dataKey="lost" {...line} stroke="var(--chart-2)" strokeDasharray="6 4" dot={{ r: 4, fill: "var(--chart-2)", strokeDasharray: "0" }} />
          </>
        ) : (
          <>
            <Bar dataKey="won" stackId={stackId} fill="var(--chart-1)" radius={stackId ? 0 : [4, 4, 0, 0]} {...bar} />
            <Bar dataKey="lost" stackId={stackId} fill="var(--chart-2)" radius={[4, 4, 0, 0]} {...bar} />
          </>
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function RingPlot({ name, rows }: { name: string; rows: { value: number; fill: string; tip: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart title={name}>
        <Tooltip content={<Tip />} />
        <Pie data={rows} dataKey="value" innerRadius="68%" outerRadius="100%" startAngle={90} endAngle={-270} stroke="var(--surface-1)" strokeWidth={2} />
      </PieChart>
    </ResponsiveContainer>
  );
}
