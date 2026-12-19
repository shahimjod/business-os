import { describe, expect, it } from "vitest";
import { Building2, Users } from "lucide-react";
import { currentLink, navRegistry, SHELL_PERMISSIONS, visibleNav, type NavGroup } from "./nav-registry";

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

  it("pattern for a module group: permission-gated items, the group is dropped when none is allowed", () => {
    // Directory (#31) adds a group like this to navRegistry; labels reuse existing keys only for the test.
    const directory: NavGroup = {
      id: "directory",
      label: "nav.organization",
      items: [
        { id: "companies", label: "nav.home", href: "/directory/companies", icon: Building2, permission: "directory.company.read", count: 128 },
        { id: "people", label: "nav.home", href: "/directory/people", icon: Users, permission: "directory.person.read" },
      ],
    };
    navRegistry.splice(1, 0, directory);
    try {
      expect(visibleNav([]).map((g) => g.id)).toEqual(["home"]);
      const groups = visibleNav(["directory.company.read"]);
      expect(groups.map((g) => g.id)).toEqual(["home", "directory"]);
      expect(groups[1]!.items.map((i) => [i.id, i.count])).toEqual([["companies", 128]]);
    } finally {
      navRegistry.splice(1, 1);
    }
  });

  it("marks the matching sub-page current, else the parent while inside its section", () => {
    const settings = navRegistry[1]!.items[0]!;
    expect(currentLink(settings, "/")).toBeNull();
    expect(currentLink(settings, "/settings/teams")).toBe("/settings/teams");
    expect(currentLink(settings, "/settings/tax-rates/abc")).toBe("/settings/tax-rates");
    expect(currentLink(settings, "/settings/unknown")).toBe("parent");
    const home = navRegistry[0]!.items[0]!;
    expect(currentLink(home, "/")).toBe("parent");
    expect(currentLink(home, "/settings/teams")).toBeNull();
  });
});
