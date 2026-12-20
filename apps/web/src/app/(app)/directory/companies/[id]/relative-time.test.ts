import { expect, it } from "vitest";
import { relativeTime } from "./relative-time";

const now = new Date("2026-12-20T12:00:00Z");
it("formats past dates", () => {
  expect(relativeTime(new Date("2026-12-20T10:00:00Z"), now)).toBe("2 hours ago");
  expect(relativeTime(new Date("2026-12-19T12:00:00Z"), now)).toBe("yesterday");
  expect(relativeTime(new Date("2026-12-20T11:59:50Z"), now)).toBe("now");
});
