import { describe, expect, it } from "vitest";
import { SELECT_MAX, isDisabled, pruneTo, toggleAllIn, toggleIn } from "./use-selection";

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

  it("pruneTo drops ids that are no longer loaded", () => {
    const five = ids.slice(0, 5);
    expect(pruneTo(new Set(five), five.slice(0, 2)).size).toBe(2);
  });

  it("isDisabled uses the pruned count", () => {
    const full = toggleAllIn(new Set(), ids);
    const pruned = pruneTo(full, ids.slice(50));
    expect(pruned.size).toBe(50);
    expect(isDisabled(pruned, ids[120]!)).toBe(false);
  });
});
