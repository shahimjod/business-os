import { describe, expect, it } from "vitest";
import { en } from "./en";
import { t } from "./t";

describe("t", () => {
  it("returns the English string for a key", () => {
    expect(t("auth.signup.title")).toBe(en["auth.signup.title"]);
  });

  it("interpolates {vars}, repeated and numeric", () => {
    expect(t("home.trial.daysLeft", { count: 14 })).toBe("14 days left");
    expect(t("home.trial.daysLeft", { count: 1 })).toBe("1 day left");
  });

  it("leaves unknown placeholders visible instead of dropping them", () => {
    expect(t("palette.switchOrg", {})).toBe("Switch organization: {name}");
  });
});
