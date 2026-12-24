import { expect, it } from "vitest";
import { weekRangeLabel } from "./task-calendar";

it("formats a week range as readable dates", () => {
  expect(weekRangeLabel("2026-12-21", "2026-12-27")).toBe("Dec 21\u2009–\u200927, 2026");
  expect(weekRangeLabel("2026-12-28", "2027-01-03")).toBe("Dec 28, 2026\u2009–\u2009Jan 3, 2027");
});
