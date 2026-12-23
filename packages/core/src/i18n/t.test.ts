import { describe, expect, it } from "vitest";
import { en } from "./en";
import { t } from "./t";

describe("t", () => {
  it("returns the English string for a key", () => {
    expect(t("auth.signup.title")).toBe(en["auth.signup.title"]);
  });

  it("interpolates {vars}, repeated and numeric", () => {
    expect(t("home.trial.line", { date: "1 Jan", count: 14 })).toBe("Trial ends 1 Jan, 14 days left");
    expect(t("home.trial.line", { date: "1 Jan", count: 1 })).toBe("Trial ends 1 Jan, 1 day left");
  });

  it("leaves unknown placeholders visible instead of dropping them", () => {
    expect(t("palette.switchOrg", {})).toBe("Switch organization: {name}");
  });
});
