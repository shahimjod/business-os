import { describe, expect, it } from "vitest";
import { readColumns } from "./use-columns";

const optional = ["domain", "industry", "owner"];
const defaults = ["domain", "owner"];

describe("readColumns", () => {
  it("falls back to defaults on garbage or null", () => {
    expect(readColumns("{not json", optional, defaults)).toEqual(new Set(defaults));
    expect(readColumns(null, optional, defaults)).toEqual(new Set(defaults));
    expect(readColumns('{"a":1}', optional, defaults)).toEqual(new Set(defaults));
  });
  it("drops unknown keys", () => {
    expect(readColumns('["industry","nope"]', optional, defaults)).toEqual(new Set(["industry"]));
  });
});
