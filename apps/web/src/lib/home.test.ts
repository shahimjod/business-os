import { describe, expect, it } from "vitest";
import { initials } from "./home";

describe("initials", () => {
  it("takes the first letters of the first and last words", () => {
    expect(initials("Ada Lovelace")).toBe("AL");
    expect(initials("  sara  van der khan ")).toBe("SK");
    expect(initials("Someone")).toBe("S");
    expect(initials("")).toBe("?");
  });
});
