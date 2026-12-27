import { expect, it } from "vitest";
import { createdDetail } from "./created-detail";

it("tells apart two records made on the same day, and says the time zone", () => {
  expect(createdDetail("2026-03-01T09:00:05Z")).not.toBe(createdDetail("2026-03-01T09:00:06Z"));
  expect(createdDetail(new Date("2026-03-01T09:00:05Z"))).toMatch(/Created Mar 1, 2026.*9:00:05.*UTC$/);
});
