import { describe, expect, it } from "vitest";
import { customFieldFilters } from "../src/custom-fields/filter";

const options = { options: [{ value: "gold", label: "Gold" }, { value: "old", label: "Old", archived: true }] };
const def = (key: string, type: Parameters<typeof customFieldFilters>[0][number]["type"], archivedAt: Date | null = null) => ({
  key,
  type,
  archivedAt,
  options: type === "select" || type === "multi_select" ? options : null,
});
const defs = [
  def("tier", "select"),
  def("tags", "multi_select"),
  def("vip", "boolean"),
  def("renewal", "date"),
  def("seats", "number"),
  def("budget", "money"),
  def("note", "text"),
  def("gone", "boolean", new Date()),
];
const match = (entry: string) => customFieldFilters(defs, [entry])[0]?.match;

describe("customFieldFilters", () => {
  it("builds the jsonb fragment of each supported type", () => {
    expect(match("tier:gold")).toEqual({ tier: "gold" });
    expect(match("tier:old")).toEqual({ tier: "old" }); // records may still hold an archived option
    expect(match("tags:gold")).toEqual({ tags: ["gold"] });
    expect(match("vip:true")).toEqual({ vip: true });
    expect(match("vip:false")).toEqual({ vip: false });
    expect(match("renewal:2027-03-01")).toEqual({ renewal: "2027-03-01" });
    expect(match("seats:-2.5")).toEqual({ seats: -2.5 });
    expect(match("budget:USD:00125050")).toEqual({ budget: { amount: "125050", currency: "USD" } });
  });

  it("ignores what no record can match: unknown, archived or unsupported fields, unknown options, unreadable values", () => {
    const hostile = [
      "nope:1", "gone:true", "note:x", "tier:platinum", "tags:", "vip:yes", "renewal:2027-02-30", "seats:1,5", "seats:1e3",
      `seats:${"9".repeat(400)}`, "budget:100", "budget:usd:100", "budget:USD:1.5", "budget:ZZZ:100", "seats:9007199254740993", "tier", ":gold", "__proto__:x", "constructor:x",
    ];
    expect(customFieldFilters(defs, hostile)).toEqual([]);
    expect(customFieldFilters(defs, undefined)).toEqual([]);
  });

  it("keeps one entry per key, the last usable one, as the panel shows one value per field", () => {
    expect(customFieldFilters(defs, ["tags:gold", "vip:true", "tags:old", "tags:nope"]).map((f) => f.entry)).toEqual(["vip:true", "tags:old"]);
  });
});
