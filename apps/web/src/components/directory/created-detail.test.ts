import { expect, it } from "vitest";
import { createdDetail } from "./created-detail";

it("tells apart two records made on the same day, in the organization's time zone, without a zone name", () => {
  expect(createdDetail("2026-03-01T09:00:05Z", "UTC")).not.toBe(createdDetail("2026-03-01T09:00:06Z", "UTC"));
  expect(createdDetail(new Date("2026-03-01T09:00:05Z"), "Asia/Riyadh")).toMatch(/^Created Mar 1, 2026, 12:00:05\sPM$/);
});
