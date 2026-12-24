import { describe, expect, it } from "vitest";
import { personDisplayName, initials } from "./names";

describe("personDisplayName", () => {
  it("combines first and last names", () => {
    expect(personDisplayName("Ada", "Lovelace")).toBe("Ada Lovelace");
  });

  it("trims whitespace around names", () => {
    expect(personDisplayName("  Ada  ", "  Lovelace  ")).toBe("Ada Lovelace");
  });

  it("returns only the first name when last name is missing", () => {
    expect(personDisplayName("Ada")).toBe("Ada");
    expect(personDisplayName("Ada", null)).toBe("Ada");
  });

  it("does not add an empty last name", () => {
    expect(personDisplayName("Ada", "  ")).toBe("Ada");
  });
});

describe("initials", () => {
  it("returns the first two name initials", () => {
    expect(initials("ada lovelace")).toBe("AL");
  });

  it("returns one initial for a single name", () => {
    expect(initials("Ada")).toBe("A");
  });

  it("trims whitespace and uppercases initials", () => {
    expect(initials("  ada   lovelace  ")).toBe("AL");
  });

  it("returns question mark for an empty name", () => {
    expect(initials("")).toBe("?");
    expect(initials("   ")).toBe("?");
  });

  it("uses the first two words, not the last", () => {
    expect(initials("Sara van der Khan")).toBe("SV");
  });

  it("uses at most two initials", () => {
    expect(initials("Ada Byron Lovelace")).toBe("AB");
  });

  it("supports Unicode initials", () => {
    expect(initials("émile zola")).toBe("ÉZ");
  });

  it("supports hyphenated names", () => {
    expect(initials("Jean-Luc Picard")).toBe("JP");
  });

  it("handles tabs between names", () => {
    expect(initials("ada\tlovelace")).toBe("AL");
  });

  it("preserves emoji as a complete first character", () => {
    expect(initials("😀 Ashik")).toBe("😀A");
  });
});
