import { describe, expect, it } from "vitest";
import { parseView, toSearchParams, type ViewSchema } from "./parse-view";

type V = { q?: string; industry?: string; sort: "name" | "created"; archived: boolean };
const schema: ViewSchema<V> = {
  safeParse(input) {
    const i = input as Record<string, unknown>;
    const issues: { path: PropertyKey[] }[] = [];
    if (i.sort !== undefined && i.sort !== "name" && i.sort !== "created") issues.push({ path: ["sort"] });
    if (issues.length) return { success: false, error: { issues } };
    return { success: true, data: { q: i.q as string | undefined, industry: i.industry as string | undefined, sort: (i.sort as V["sort"]) ?? "name", archived: i.archived === true } };
  },
  parse(input) {
    const r = this.safeParse(input);
    if (!r.success) throw new Error("bad");
    return r.data;
  },
};

describe("parseView", () => {
  it("reads the chosen ids of an export back as a list", () => {
    const seen: unknown[] = [];
    const spy: ViewSchema<V> = { ...schema, safeParse: (input) => (seen.push(input), schema.safeParse(input)) };
    parseView(spy, Object.fromEntries(new URLSearchParams(toSearchParams({ ids: ["a", "b"] }, {}))));
    expect(seen[0]).toEqual({ ids: ["a", "b"] });
  });
  it("drops only the invalid key", () => {
    expect(parseView(schema, { sort: "bogus", q: "acme" })).toMatchObject({ q: "acme", sort: "name", archived: false });
  });
  it("coerces only archived to boolean", () => {
    expect(parseView(schema, { q: "true" }).q).toBe("true");
    expect(parseView(schema, { q: "false" }).q).toBe("false");
    expect(parseView(schema, { industry: "false" }).industry).toBe("false");
    expect(parseView(schema, { archived: "true" }).archived).toBe(true);
  });
  it("takes the first value of an array param", () => {
    expect(parseView(schema, { q: ["a", "b"] }).q).toBe("a");
  });
});

describe("toSearchParams", () => {
  it("omits defaults and empty values", () => {
    const defaults = { sort: "name", archived: false };
    expect(toSearchParams({ q: "acme", sort: "name", archived: true }, defaults)).toBe("q=acme&archived=true");
    expect(toSearchParams({ sort: "name", archived: false }, defaults)).toBe("");
  });
  it("joins arrays with commas", () => {
    expect(toSearchParams({ columns: ["a", "b"] }, {})).toBe("columns=a%2Cb");
  });
});

describe("custom field filters", () => {
  it("round-trips f through one parameter; values may hold commas, percent signs and colons", () => {
    const passes = { safeParse: (input: unknown) => ({ success: true as const, data: input }), parse: (input: unknown) => input };
    const f = ["city:contains:a,b:c", "name:is:100%2C, 5%", "phone:empty"];
    const query = toSearchParams({ f }, {});
    expect(parseView(passes, Object.fromEntries(new URLSearchParams(query)))).toEqual({ f });
    expect(toSearchParams({ f: ["city:contains:Bengaluru"] }, {})).toBe("f=city%3Acontains%3ABengaluru");
    expect(toSearchParams({ f: [] }, {})).toBe("");
  });

  it("round-trips cf through the URL as one comma-separated list", () => {
    const anything: ViewSchema<{ cf?: string[] }> = { safeParse: (i) => ({ success: true, data: i as { cf?: string[] } }), parse: (i) => i as { cf?: string[] } };
    const cf = ["tier:gold", "budget:USD:100"];
    const qs = toSearchParams({ cf }, {});
    expect(parseView(anything, Object.fromEntries(new URLSearchParams(qs))).cf).toEqual(cf);
  });
});
