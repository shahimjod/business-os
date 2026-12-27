import { CUSTOM_FILTERS_MAX } from "@orbit/core/custom-fields/limits";
import { describe, expect, it } from "vitest";
import { searchRecordsInput } from "../src/search";
import { dealViewQuery } from "../src/view-schema";

describe("crm search text", () => {
  it("rejects a NUL byte on q (Postgres cannot take it)", () => {
    for (const schema of [dealViewQuery, searchRecordsInput]) {
      expect(schema.safeParse({ q: "a\u0000b" }).error?.issues.map((i) => i.path[0])).toEqual(["q"]);
      expect(schema.parse({ q: " ab " })).toMatchObject({ q: "ab" });
    }
  });
});

it("takes at most CUSTOM_FILTERS_MAX custom field filters", () => {
  const cf = Array.from({ length: CUSTOM_FILTERS_MAX }, (_, i) => `f${i}:1`);
  expect(dealViewQuery.safeParse({ cf }).success).toBe(true);
  expect(dealViewQuery.safeParse({ cf: [...cf, "x:1"] }).success).toBe(false);
});
