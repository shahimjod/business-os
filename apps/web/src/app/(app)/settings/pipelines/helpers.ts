import { percentToBps } from "../../../../lib/tax-percent";

/** `ids` with `id` moved one place (`dir` -1 up, 1 down); null at an edge or for an unknown id. */
export function moveId(ids: readonly string[], id: string, dir: -1 | 1): string[] | null {
  const from = ids.indexOf(id);
  const to = from + dir;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/** Stage win probability "12.5" -> 1250 basis points; null unless 0–100 with at most 2 decimals. */
export function stagePercentToBps(input: string): number | null {
  const bps = percentToBps(input);
  return bps !== null && bps <= 10_000 ? bps : null;
}
