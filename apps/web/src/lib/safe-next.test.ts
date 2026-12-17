import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps same-origin relative paths", () => {
    expect(safeNext("/invite/abc?x=1")).toBe("/invite/abc?x=1");
  });
  it.each([null, undefined, "", "https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "invite"])(
    "falls back to / for %s",
    (v) => expect(safeNext(v)).toBe("/"),
  );
});
