import { describe, expect, it } from "vitest";
import { trialDaysLeft } from "./trial";

const DAY = 86_400_000;
const now = new Date("2026-12-17T10:00:00Z");

describe("trialDaysLeft", () => {
  it("counts a partial day as a whole day", () => {
    expect(trialDaysLeft(new Date(now.getTime() + 14 * DAY - 5_000), now)).toBe(14);
    expect(trialDaysLeft(new Date(now.getTime() + 1), now)).toBe(1);
  });
  it("is 0 once the trial has ended, null without a trial", () => {
    expect(trialDaysLeft(now, now)).toBe(0);
    expect(trialDaysLeft(new Date(now.getTime() - DAY), now)).toBe(0);
    expect(trialDaysLeft(null, now)).toBeNull();
  });
});
