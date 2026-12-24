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
