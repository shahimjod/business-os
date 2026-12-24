/** A number field's min/max as typed: undefined when blank, null when it is not a plain decimal. */
export function parseBound(input: string): number | undefined | null {
  const s = input.trim();
  if (s === "") return undefined;
  const n = Number(s);
  return /^-?\d+(\.\d+)?$/.test(s) && Number.isFinite(n) ? n : null;
}
