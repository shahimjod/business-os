/** Basis points accepted by the tax rate service (0–1000%). */
const MAX_BPS = 100_000;

/** "7.25" -> 725. Decimal string math (no floats); at most 2 decimals; null when invalid or out of range. */
export function percentToBps(input: string): number | null {
  const m = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const bps = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return bps <= MAX_BPS ? bps : null;
}

/** 725 -> "7.25", 2000 -> "20". */
export function bpsToPercent(bps: number): string {
  const frac = String(bps % 100).padStart(2, "0").replace(/0+$/, "");
  return frac ? `${Math.floor(bps / 100)}.${frac}` : String(Math.floor(bps / 100));
}
