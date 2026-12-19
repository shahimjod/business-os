import { describe, expect, it } from "vitest";
import { SHELL_PERMISSIONS, visibleNav } from "./nav-registry";

const ids = (allowed: string[]) =>
  visibleNav(allowed).map((g) => ({ group: g.id, items: g.items.map((i) => [i.id, ...(i.children ?? []).map((c) => c.href)]) }));

describe("nav registry", () => {
  it("shows Home only when the user holds no shell permission", () => {
    expect(ids([])).toEqual([{ group: "home", items: [["home"]] }]);
  });

  it("nests the Settings pages the user may read under Organization", () => {
    expect(ids(["org.settings.read"])).toEqual([
      { group: "home", items: [["home"]] },
      { group: "organization", items: [["settings", "/settings/organization", "/settings/currencies", "/settings/tax-rates"]] },
    ]);
    expect(ids(["org.settings.read", "org.member.read"])[1]!.items[0]).toEqual([
      "settings",
      "/settings/organization",
      "/settings/members",
      "/settings/teams",
      "/settings/currencies",
      "/settings/tax-rates",
    ]);
  });

  it("lists every permission the nav checks", () => {
    expect(SHELL_PERMISSIONS).toEqual(expect.arrayContaining(["org.settings.read", "org.member.read", "org.member.invite", "org.team.manage"]));
  });
});
