import { expect, it } from "vitest";
import { countryRules } from "./index";
import { other } from "./other";

it("gives the common rules for every code without rules of its own", () => {
  for (const code of ["DE", "XX", "constructor", "toString", "__proto__"]) expect(countryRules(code), code).toBe(other);
});
