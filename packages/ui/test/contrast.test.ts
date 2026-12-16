import { describe, expect, it } from "vitest";
import { contrastRatio, readTokens } from "../scripts/check-contrast";

describe("contrastRatio", () => {
  it("black on white is 21", () => expect(contrastRatio("#000", "#ffffff")).toBeCloseTo(21, 5));
  it("same color is 1", () => expect(contrastRatio("#4f46e5", "#4F46E5")).toBeCloseTo(1, 5));
  it("rejects non-hex", () => expect(() => contrastRatio("red", "#fff")).toThrow());
});

const AA_TEXT: [string, string][] = [
  ["text", "bg"],
  ["text", "surface-1"],
  ["text-muted", "bg"],
  ["accent-fg", "accent"],
  ["danger", "bg"],
];

describe.each(["light", "dark"] as const)("%s theme contrast", (theme) => {
  const tokens = readTokens(theme);
  it.each(AA_TEXT)("%s on %s >= 4.5", (fg, bg) => {
    expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(4.5);
  });
  it("focus-ring on bg >= 3", () => {
    expect(contrastRatio(tokens["focus-ring"]!, tokens["bg"]!)).toBeGreaterThanOrEqual(3);
  });
  it("exposes required tokens", () => {
    for (const k of ["surface-2", "border", "success", "warning", "info", "radius-sm", "radius-md", "space-1", "space-12", "font-sans", "font-mono", "text-base", "ease-out", "dur-fast", "dur-base"]) {
      expect(tokens[k], k).toBeTruthy();
    }
  });
});
