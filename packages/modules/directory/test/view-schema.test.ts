import { describe, expect, it } from "vitest";
import { companyViewQuery, personViewQuery } from "../src/view-schema";

/** parseView (web) drops the keys named in the issue paths, so the path matters as much as the rejection. */
const badKeys = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) => r.error?.issues.map((i) => i.path[0]);

describe("directory view query", () => {
  it("rejects a NUL byte in search text on the offending key (Postgres cannot take it)", () => {
    expect(badKeys(companyViewQuery.safeParse({ q: "a\u0000b" }))).toEqual(["q"]);
    expect(badKeys(companyViewQuery.safeParse({ industry: "\u0000" }))).toEqual(["industry"]);
    expect(badKeys(personViewQuery.safeParse({ q: "a\u0000b" }))).toEqual(["q"]);
    expect(companyViewQuery.parse({ q: " ab ", industry: "IT" })).toMatchObject({ q: "ab", industry: "IT" });
  });
});

describe("custom field filters in the view query", () => {
  it("takes at most 5 entries, without NUL bytes", () => {
    const five = ["a:1", "b:1", "c:1", "d:1", "e:1"];
    for (const schema of [companyViewQuery, personViewQuery]) {
      expect(schema.parse({ cf: five }).cf).toEqual(five);
      expect(badKeys(schema.safeParse({ cf: [...five, "f:1"] }))).toEqual(["cf"]);
      expect(badKeys(schema.safeParse({ cf: ["a:\u0000"] }))).toEqual(["cf"]);
      expect(badKeys(schema.safeParse({ cf: ["a:".padEnd(200, "x")] }))).toEqual(["cf"]);
    }
  });
});
