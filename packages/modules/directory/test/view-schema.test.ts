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

describe("field filters in the view query", () => {
  const f = (entries: unknown, schema: typeof companyViewQuery | typeof personViewQuery = companyViewQuery) => schema.parse({ f: entries }).f;

  it("keeps readable entries; the value may hold colons, commas and wildcards", () => {
    const entries = ["city:contains:a:b, c%_", "name:is:Acme", "website:not_empty", "region:empty"];
    expect(f(entries)).toEqual(entries);
    expect(f(["city:contains:  Pune "])).toEqual(["city:contains:Pune"]);
    expect(f(["city:empty:left over"])).toEqual(["city:empty"]);
    expect(f(["jobTitle:starts:Head", "company:not_contains:x"], personViewQuery)).toEqual(["jobTitle:starts:Head", "company:not_contains:x"]);
  });
  it("drops unreadable entries and the second one of a field, alone", () => {
    const bad = ["city", "city:", "city:like:x", "city:contains", "city:contains: ", "owner_id:is:x", "__proto__:is:x", "constructor:empty", "phone:is:a\u0000", `phone:is:${"x".repeat(101)}`];
    for (const entry of bad) expect(f([entry, "name:is:A"]), entry).toEqual(["name:is:A"]);
    expect(f(["city:is:A", "city:is:B"])).toEqual(["city:is:A"]);
    expect(f(["jobTitle:is:x"])).toBeUndefined();
    expect(f(["city:is:x"], personViewQuery)).toBeUndefined();
  });
  it("takes at most 5", () => {
    const five = ["name:is:a", "domain:is:a", "website:is:a", "phone:is:a", "city:is:a"];
    expect(f(five)).toEqual(five);
    expect(badKeys(companyViewQuery.safeParse({ f: [...five, "region:is:a"] }))).toEqual(["f"]);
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
