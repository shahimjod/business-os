import { describe, expect, it } from "vitest";
import { SELECT_MAX, isDisabled, toggleAllIn, toggleIn } from "./use-selection";

const ids = Array.from({ length: 150 }, (_, i) => `id${i}`);

describe("selection helpers", () => {
  it("toggleAll selects at most 100", () => {
    const s = toggleAllIn(new Set(), ids);
    expect(s.size).toBe(SELECT_MAX);
    expect(isDisabled(s, ids[120]!)).toBe(true);
    expect(isDisabled(s, ids[5]!)).toBe(false);
  });

  it("toggle refuses the 101st and removes a selected id", () => {
    const full = toggleAllIn(new Set(), ids);
    expect(toggleIn(full, ids[120]!)).toBe(full);
    expect(toggleIn(full, ids[0]!).size).toBe(99);
  });

  it("clear empties", () => {
    expect(toggleAllIn(toggleAllIn(new Set(), ids), ids).size).toBe(0);
  });

  it("toggleAll again when all loaded selected clears", () => {
    const few = ids.slice(0, 10);
    expect(toggleAllIn(toggleAllIn(new Set(), few), few).size).toBe(0);
  });
});
