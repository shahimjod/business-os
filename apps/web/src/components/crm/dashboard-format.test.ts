import { expect, it } from "vitest";
import { barPercent, monthLabel, weekLabel } from "./dashboard-format";

it("barPercent is 0 when there is nothing to show", () => {
  expect(barPercent(0, 0)).toBe(0);
  expect(barPercent(0, 10)).toBe(0);
  expect(barPercent(5, 0)).toBe(0);
});

it("barPercent rounds to a whole percent", () => {
  expect(barPercent(5, 10)).toBe(50);
  expect(barPercent(10, 10)).toBe(100);
  expect(barPercent(1, 3)).toBe(33);
});

it("barPercent keeps a visible sliver for any positive value", () => {
  expect(barPercent(1, 1000)).toBe(2);
});

it("monthLabel formats a YYYY-MM key", () => {
  expect(monthLabel("2026-12")).toBe("Dec 2026");
  expect(monthLabel("2027-01")).toBe("Jan 2027");
});

it("weekLabel formats a Monday date in month-first order", () => {
  expect(weekLabel("2026-12-21")).toBe("Dec 21");
  expect(weekLabel("2027-01-04")).toBe("Jan 4");
});
