import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it.each(["/invite/abc?x=1", "/settings/tax-rates?x=1#y"])("keeps same-origin path %s", (v) => {
    expect(safeNext(v)).toBe(v);
  });

  it.each([
    null,
    undefined,
    "",
    "invite",
    "https://evil.test",
    "javascript:alert(1)",
    "//evil.test",
    "/\\evil.test",
    "/\\\\evil.test",
    "/\t/evil.test", // what useSearchParams yields for /%09/evil.test
    "/\n/evil.test",
    "/\r/evil.test",
    "/\r\\evil.test",
    "/ok\u0000",
    "/ok\u007f",
    // dot segments must not collapse into a protocol-relative //host
    "/.//evil.test",
    "/..//evil.test",
    "/%2e//evil.test",
    "/%2E%2E//evil.test",
    "/a/..//evil.test",
  ])("falls back to / for %j", (v) => expect(safeNext(v)).toBe("/"));

  it.each(["/%09/evil.test", "/%2F%2Fevil.test"])("keeps still-encoded %s as a same-origin path", (v) => {
    const out = safeNext(v);
    expect(out).toBe(v);
    expect(new URL(out, "https://app.test").origin).toBe("https://app.test");
  });
});
