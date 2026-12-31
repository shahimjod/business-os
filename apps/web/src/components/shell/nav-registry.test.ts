import { can, type Grant } from "@orbit/core";
import { describe, expect, it } from "vitest";
import { currentLink, navPages, navRegistry, SHELL_PERMISSIONS, shellPermissions, visibleNav } from "./nav-registry";

const ids = (allowed: string[]) =>
  visibleNav(allowed).map((g) => ({ group: g.id, items: g.items.map((i) => [i.id, ...(i.children ?? []).map((c) => c.href)]) }));

describe("nav registry", () => {
  it("Overview is visible with crm.deal.read and hidden without it", () => {
  const groups = visibleNav(["crm.deal.read"]);
  const crm = groups.find((g) => g.id === "crm")!;

  expect(crm.items[0]).toMatchObject({
    id: "crm-overview",
    label: "nav.crmOverview",
    href: "/crm",
  });

  expect(visibleNav(["directory.company.read"]).map((g) => g.id))
    .not.toContain("crm");
});

it("Overview is active only on /crm", () => {
  const overview = navRegistry
    .find((g) => g.id === "crm")!
    .items.find((i) => i.id === "crm-overview")!;

  expect(currentLink(overview, "/crm")).toBe("parent");
  expect(currentLink(overview, "/crm/deals")).toBeNull();
});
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

  it("shows Directory only with directory.company.read", () => {
    expect(visibleNav([]).map((g) => g.id)).toEqual(["home"]);
    const groups = visibleNav(["directory.company.read"]);
    expect(groups.map((g) => g.id)).toEqual(["home", "directory"]);
    expect(groups[1]!.items[0]).toMatchObject({ href: "/directory/companies", activePrefix: "/directory" });
    expect(SHELL_PERMISSIONS).toContain("directory.company.read");
  });

  it("Deals is visible with crm.deal.read", () => {
    const groups = visibleNav(["crm.deal.read"]);
    expect(groups.map((g) => g.id)).toEqual(["home", "crm"]);
    expect(groups[1]!.items.find((i) => i.id === "deals")).toMatchObject({
  id: "deals",
  href: "/crm/deals/board",
  activePrefix: "/crm/deals",
});
    expect(SHELL_PERMISSIONS).toContain("crm.deal.read");
  });

  it("Deals is hidden without it", () => {
    expect(visibleNav(["directory.company.read"]).map((g) => g.id)).not.toContain("crm");
  });

  it("currentLink is parent on /crm/deals/abc", () => {
    const deals = navRegistry
  .find((g) => g.id === "crm")!
  .items.find((i) => i.id === "deals")!;
    expect(currentLink(deals, "/crm/deals/abc")).toBe("parent");
    expect(currentLink(deals, "/directory/companies")).toBeNull();
  });

  it("Tasks is visible with crm.task.read", () => {
    const crm = visibleNav(["crm.task.read"]).find((g) => g.id === "crm")!;
    expect(crm.items.find((i) => i.id === "tasks")).toMatchObject({ label: "nav.tasks", href: "/crm/tasks", activePrefix: "/crm/tasks" });
    expect(SHELL_PERMISSIONS).toContain("crm.task.read");
  });

  it("Tasks is hidden without it", () => {
    const crm = visibleNav(["crm.deal.read"]).find((g) => g.id === "crm")!;
    expect(crm.items.map((i) => i.id)).not.toContain("tasks");
  });

  it("currentLink is parent on /crm/tasks/calendar", () => {
    const tasks = navRegistry.find((g) => g.id === "crm")!.items.find((i) => i.id === "tasks")!;
    expect(currentLink(tasks, "/crm/tasks/calendar")).toBe("parent");
    expect(currentLink(tasks, "/crm/deals")).toBeNull();
  });

  it("shows Finance only with finance.books.view", () => {
    expect(visibleNav(["directory.company.read"]).map((g) => g.id)).not.toContain("finance");
    const finance = visibleNav(["finance.books.view"]).find((g) => g.id === "finance")!;
    expect(finance.items.map((i) => i.href)).toEqual(["/finance", "/finance/accounts", "/finance/journal"]);
    expect(currentLink(finance.items[0]!, "/finance/accounts")).toBeNull();
    expect(currentLink(finance.items[2]!, "/finance/journal/abc")).toBe("parent");
    expect(SHELL_PERMISSIONS).toContain("finance.books.view");
  });

  it("offers Finance only for scope all, as its pages do; other modules for any scope", () => {
    const groups = (scope: Grant["scope"]) => {
      const grants: Grant[] = [{ permission: "finance.books.view", scope }, { permission: "crm.deal.read", scope }];
      return ids(shellPermissions((p) => can(grants, p))).map((g) => g.group);
    };
    for (const scope of ["own", "team"] as const) expect(groups(scope)).toEqual(["home", "crm"]);
    expect(groups("all")).toEqual(["home", "crm", "finance"]);
  });

  it("marks the matching sub-page current, else the parent while inside its section", () => {
    const settings = navRegistry.find((g) => g.id === "organization")!.items[0]!;
    expect(currentLink(settings, "/")).toBeNull();
    expect(currentLink(settings, "/settings/teams")).toBe("/settings/teams");
    expect(currentLink(settings, "/settings/tax-rates/abc")).toBe("/settings/tax-rates");
    expect(currentLink(settings, "/settings/unknown")).toBe("parent");
    const home = navRegistry[0]!.items[0]!;
    expect(currentLink(home, "/")).toBe("parent");
    expect(currentLink(home, "/settings/teams")).toBeNull();
  });
});

it("lists every sidebar page once for the palette, each with its own permission", () => {
  const pages = navPages();
  expect(pages.map((p) => p.href)).toEqual(
    navRegistry.flatMap((g) => g.items).flatMap((i) => (i.children ?? [i]).map((x) => x.href)),
  );
  expect(new Set(pages.map((p) => p.href)).size).toBe(pages.length);
  expect(pages.find((p) => p.href === "/crm/tasks")).toMatchObject({ label: "nav.tasks", permission: "crm.task.read", section: "nav.crm" });
  expect(pages.find((p) => p.href === "/settings/members")).toMatchObject({ permission: "org.member.read", section: "nav.settings" });
  expect(SHELL_PERMISSIONS).toContain("crm.deal.create");
});
