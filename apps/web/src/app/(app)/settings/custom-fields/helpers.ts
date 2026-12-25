/** A number field's min/max as typed: undefined when blank, null when it is not a plain decimal. */
export function parseBound(input: string): number | undefined | null {
  const s = input.trim();
  if (s === "") return undefined;
  const n = Number(s);
  return /^-?\d+(\.\d+)?$/.test(s) && Number.isFinite(n) ? n : null;
}

/** A stored bound as plain decimals: String() gives "1e-7", which parseBound refuses. */
export const boundText = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("en-US", { useGrouping: false, maximumSignificantDigits: 21 }));
