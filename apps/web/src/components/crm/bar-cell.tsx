
import { barPercent } from "./dashboard-format";

type BarCellProps = {
  value: number;
  max: number;
  tone: "accent" | "success" | "danger";
  label: string;
};

const toneClasses = {
  accent: "bg-accent",
  success: "bg-success",
  danger: "bg-danger",
};

export function BarCell({
  value,
  max,
  tone,
  label,
}: BarCellProps): React.JSX.Element {
  const pct = barPercent(value, max);

  return (
    <div className="flex items-center gap-2">
      <span className="w-10 text-right tabular-nums">{label}</span>
      <div
        aria-hidden="true"
        className="h-2 flex-1 rounded-full bg-surface-2"
      >
        <div
          className={`h-2 rounded-full ${toneClasses[tone]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
