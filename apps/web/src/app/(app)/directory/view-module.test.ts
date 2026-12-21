import { describe, expect, it } from "vitest";
import { resolveViewModule } from "./view-module";

describe("resolveViewModule", () => {
  it("accepts the two list modules", () => {
    expect(resolveViewModule("companies")).toBe("companies");
    expect(resolveViewModule("people")).toBe("people");
  });
  it("rejects inherited and unknown keys", () => {
    for (const m of ["constructor", "__proto__", "toString", "deals", "", 1, null, undefined]) expect(resolveViewModule(m)).toBeNull();
  });
});
