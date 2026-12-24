import { describe, expect, it } from "vitest";
import { hasRealYear, noNul } from "../src/contact";
import { decodeListCursor, encodeListCursor } from "../src/kernel/helpers";

const id = "0190f100-0000-7000-8000-00000000000a";

describe("noNul", () => {
  it.each([["NUL", "a\u0000b"], ["a lone high surrogate", "a\ud800b"], ["a lone low surrogate", "a\udc00b"]])("refuses %s", (_, v) => {
    expect(noNul(v)).toBe(false);
  });
  it("accepts accents, Arabic, Chinese and emoji", () => {
    expect(noNul("Crème Brûlée شركة 公司 👩‍💻")).toBe(true);
  });
});

describe("hasRealYear", () => {
  it("refuses only year 0", () => {
    expect(hasRealYear("0000-01-01")).toBe(false);
    expect(hasRealYear("0001-01-01")).toBe(true);
    expect(hasRealYear("2027-01-20T10:00:00Z")).toBe(true);
  });
});

describe("list cursor", () => {
  it("refuses values that Postgres cannot read", () => {
    expect(() => decodeListCursor(encodeListCursor("created", "asc", "0000-01-01T00:00:00Z", id), "created", "asc")).toThrow();
    expect(() => decodeListCursor(encodeListCursor("name", "asc", "a\ud800", id), "name", "asc")).toThrow();
    expect(decodeListCursor(encodeListCursor("created", "asc", "2027-01-20T10:00:00Z", id), "created", "asc")).toEqual(["2027-01-20T10:00:00Z", id]);
  });
});
