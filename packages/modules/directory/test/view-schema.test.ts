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
