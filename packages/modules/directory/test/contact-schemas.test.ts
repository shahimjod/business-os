import { describe, expect, it } from "vitest";
import { domainSchema, emailSchema } from "../src/schemas";

const out = (s: { safeParse: (v: unknown) => { success: boolean; data?: unknown } }, v: string) => {
  const r = s.safeParse(v);
  return r.success ? r.data : "INVALID";
};

describe("domainSchema / emailSchema pinned outputs", () => {
  it.each([
    ["https://www.Acme.com/about?x", "acme.com"],
    ["ACME.com:8080", "acme.com"],
    ["www.com", "INVALID"],
    ["", "INVALID"],
    ["not a domain", "INVALID"],
    ["münchen.de", "INVALID"],
  ])("domain %j -> %j", (i, o) => expect(out(domainSchema, i)).toBe(o));

  it.each([
    [" a@B.com ", "a@b.com"],
    ["", "INVALID"],
    ["nope", "INVALID"],
    ["a..b@x.com", "INVALID"], // core normalizeEmail accepts this: blocks swap
  ])("email %j -> %j", (i, o) => expect(out(emailSchema, i)).toBe(o));
});

// The path-stripping regex is quadratic on long input with newlines, and runs before any permission check.
describe("domainSchema input limit", () => {
  it("refuses input over 2048 characters before the transform", () => {
    const r = domainSchema.safeParse(`acme.com/${"x".repeat(2048)}`);
    expect(r.error?.issues.map((i) => i.code)).toEqual(["too_big"]);
  });
  it("strips a path that contains a newline in one pass", () => {
    expect(out(domainSchema, "acme.com/a\nb")).toBe("acme.com");
  });
});
