import { expect, it } from "vitest";
import { monthKeys, weekKeys } from "../src/dashboard";

it("monthKeys ends at the current month, oldest first", () => {
  expect(monthKeys("2026-12", 6)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
});

it("monthKeys wraps the year", () => {
  expect(monthKeys("2027-02", 3)).toEqual(["2026-12", "2027-01", "2027-02"]);
});

it("weekKeys ends at the current Monday, oldest first", () => {
  expect(weekKeys("2026-12-21", 3)).toEqual(["2026-12-07", "2026-12-14", "2026-12-21"]);
});

it("weekKeys wraps the year", () => {
  expect(weekKeys("2027-01-04", 2)).toEqual(["2026-12-28", "2027-01-04"]);
});